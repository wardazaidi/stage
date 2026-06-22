/**
 * ============================================
 * 📊 EXERCICE ACTIONS MANAGER
 * Gestion avancée des exercices (clôture, création suivant/précédent)
 * ============================================
 */

class ExerciceActionsManager {
    constructor() {
        this.currentAdmin = null;
        /** File d’attente pour enchaîner modale « hors fenêtre 15 j » → confirmation création */
        this._pendingAdjacentConfirm = null;
    }

    /**
     * Initialiser le gestionnaire
     */
    init() {
        console.log('📊 Initialisation Exercice Actions Manager...');
        this.currentAdmin = dataManager.getCurrentAdministrateur();
        this.ensureHubParentBridge();
    }

    /**
     * Shell React : le legacy est dans une iframe — sans cela, les modales ne couvrent que la zone iframe
     * (impression de « vue » intégrée, pas de vraie fenêtre plein HUB).
     */
    _usesParentModalMount() {
        try {
            if (window.self === window.top) return false;
            return !!(window.parent && window.parent.document && window.parent.document.body);
        } catch (_) {
            return false;
        }
    }

    /**
     * Jusqu'au 30/04/2026 inclus : la règle « exercice suivant seulement à ≤15 jours du début » est désactivée.
     */
    _estPeriodeSansDelai15JoursExerciceSuivant() {
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const limite = new Date(2026, 3, 30);
        limite.setHours(0, 0, 0, 0);
        return today <= limite;
    }

    ensureHubParentBridge() {
        if (!this._usesParentModalMount()) return;
        try {
            const iw = window;
            const pw = window.parent;
            /* Toujours à jour : les onclick des vues s’exécutent dans l’iframe ; le parent sert surtout au montage des modales. */
            try {
                iw.__finaxisEAM = this;
            } catch (_) {}
            try {
                pw.__finaxisEAM = this;
            } catch (_) {}
            if (pw.__finaxisLegacyHubBridge) return;
            pw.__finaxisLegacyHubBridge = true;
            pw.__finaxisLegacyCloseModal = function (modalId) {
                try {
                    const m = iw.document.getElementById(modalId);
                    if (m) {
                        if (m.tagName === 'DIALOG' && m.open) m.close();
                        m.remove();
                    }
                } catch (_) {}
                try {
                    const pm = pw.document.getElementById(modalId);
                    if (pm) {
                        if (pm.tagName === 'DIALOG' && pm.open) pm.close();
                        pm.remove();
                    }
                } catch (_) {}
                if (modalId === 'confirmCreationModal' && typeof iw.finaxisTryResumeExerciceActionsAfterConfirmClose === 'function') {
                    try {
                        iw.finaxisTryResumeExerciceActionsAfterConfirmClose();
                    } catch (_) {}
                }
            };
            pw.__finaxisLegacyShowView = function (viewName) {
                if (typeof iw.showView === 'function') iw.showView(viewName);
            };
        } catch (_) {}
    }

    _getModalMountBody() {
        this.ensureHubParentBridge();
        return this._usesParentModalMount() ? window.parent.document.body : document.body;
    }

    _legacyCloseOnclick(modalId) {
        this.ensureHubParentBridge();
        return this._usesParentModalMount()
            ? `__finaxisLegacyCloseModal('${modalId}')`
            : `closeModal('${modalId}')`;
    }

    _eamRef() {
        this.ensureHubParentBridge();
        return this._usesParentModalMount() ? '__finaxisEAM' : 'exerciceActionsManager';
    }

    _completionGoModulesOnclick() {
        return `if(typeof showView==='function')showView('maSocieteModules')`;
    }

    _fermerModal(modalId) {
        const rm = (doc) => {
            try {
                const el = doc.getElementById(modalId);
                if (!el) return;
                if (el.tagName === 'DIALOG' && el.open) el.close();
                el.remove();
            } catch (_) {}
        };
        rm(document);
        try {
            if (this._usesParentModalMount()) rm(window.parent.document);
        } catch (_) {}
    }

    /**
     * Quitter l'UI « Actions sur l'exercice » (vue ou ancienne modale dialog si présente).
     */
    _closeActionsExerciceUi() {
        try {
            if (typeof getVisibleDashboardViewName === 'function') {
                const v = getVisibleDashboardViewName();
                if (v === 'exerciceActions' && typeof showView === 'function') {
                    showView('exercices');
                    return;
                }
            }
        } catch (_) {}
        this._fermerModal('exerciceActionsModal');
    }

    _modalGetElementById(id) {
        try {
            const el = document.getElementById(id);
            if (el) return el;
        } catch (_) {}
        if (this._usesParentModalMount()) {
            try {
                return window.parent.document.getElementById(id);
            } catch (_) {}
        }
        return null;
    }

    syncCurrentAdmin() {
        try {
            if (typeof dataManager !== 'undefined' && typeof dataManager.getCurrentAdministrateur === 'function') {
                const fresh = dataManager.getCurrentAdministrateur();
                if (fresh) this.currentAdmin = fresh;
            }
        } catch (_) {}
        return this.currentAdmin;
    }

    getCurrentSociete() {
        const admin = this.syncCurrentAdmin();
        if (!admin) return null;
        try {
            if (typeof admin.getSocieteCourante === 'function') return admin.getSocieteCourante();
        } catch (_) {}
        return admin.societe || null;
    }

    /**
     * Formater une date en YYYY-MM-DD (date locale, évite les décalages UTC de toISOString)
     */
    dateToYYYYMMDD(date) {
        if (typeof date === 'string') {
            date = new Date(date);
        }
        const y = date.getFullYear();
        const m = String(date.getMonth() + 1).padStart(2, '0');
        const d = String(date.getDate()).padStart(2, '0');
        return `${y}-${m}-${d}`;
    }

    /**
     * Fin d'exercice sur 12 mois « fin de mois » : dernier jour du mois (mois de début + 11).
     * Aligné sur les modèles (ex. 01/07/2024 → 30/06/2025, 01/01/2024 → 31/12/2024).
     * @param {string} dateDebutStr - YYYY-MM-DD
     * @returns {string} YYYY-MM-DD ou chaîne vide si invalide
     */
    calculerDateFin12MoisFinDeMois(dateDebutStr) {
        const s = (dateDebutStr || '').trim().split('T')[0];
        const p = s.split('-');
        if (p.length < 3) return '';
        const y = parseInt(p[0], 10);
        const mo = parseInt(p[1], 10);
        if (!y || !mo || mo < 1 || mo > 12) return '';
        const fin = new Date(y, mo - 1 + 12, 0);
        return this.dateToYYYYMMDD(fin);
    }

    /**
     * Modal « Modifier l'exercice » : recalcule la date de fin à partir de la date de début.
     */
    appliquerModifDateFinAutomatique() {
        const elDebut = this._modalGetElementById('modifDateDebut');
        const elFin = this._modalGetElementById('modifDateFin');
        if (!elDebut || !elFin || !elDebut.value) return;
        const calc = this.calculerDateFin12MoisFinDeMois(elDebut.value);
        if (calc) {
            elFin.value = calc;
            this.synchroniserModifCodeExerciceAffichage();
        }
    }

    /**
     * Code EXAAAAmm à partir de la date de clôture (YYYY-MM-DD).
     */
    genererCodeDepuisDateFinYYYYMMDD(dateFinStr) {
        if (!dateFinStr) return null;
        const str = String(dateFinStr).trim().split('T')[0];
        const match = str.match(/^(\d{4})-(\d{2})/);
        if (match) return `EX${match[1]}${match[2]}`;
        const date = new Date(str);
        if (isNaN(date.getTime())) return null;
        const year = date.getFullYear();
        const month = (date.getMonth() + 1).toString().padStart(2, '0');
        return `EX${year}${month}`;
    }

    /** Met à jour le champ libellé « Code exercice » dans la modale modifier. */
    synchroniserModifCodeExerciceAffichage() {
        const el = this._modalGetElementById('modifCodeExercice');
        const code = this.genererCodeExerciceAutomatique();
        if (el && code) el.value = code;
    }

    /**
     * Formater une date au format français JJ/MM/AAAA
     */
    formatDateFr(date) {
        if (typeof date === 'string') {
            date = new Date(date);
        }
        const jour = String(date.getDate()).padStart(2, '0');
        const mois = String(date.getMonth() + 1).padStart(2, '0');
        const annee = date.getFullYear();
        return `${jour}/${mois}/${annee}`;
    }

    /**
     * Calculer la durée en mois uniquement (arrondi)
     */
    calculerDureeMois(dateDebut, dateFin) {
        const debut = new Date(dateDebut);
        const fin = new Date(dateFin);
        
        const moisDiff = (fin.getFullYear() - debut.getFullYear()) * 12 + 
                         (fin.getMonth() - debut.getMonth());
        
        const joursDiff = fin.getDate() - debut.getDate();
        
        // Si plus de 15 jours, arrondir au mois supérieur
        const moisTotal = joursDiff >= 15 ? moisDiff + 1 : moisDiff;
        
        return moisTotal;
    }

    /**
     * Vérifier l'unicité d'une période
     */
    verifierUnicitePeriode(dateDebut, dateFin) {
        const societe = this.getCurrentSociete();
        if (!this.currentAdmin || !societe) {
            return false;
        }

        const debut = new Date(dateDebut);
        const fin = new Date(dateFin);

        // Vérifier si un exercice chevauche cette période
        return (societe.exercices || []).some(ex => {
            const exDebut = new Date(ex.dateDebut);
            const exFin = new Date(ex.dateFin);

            // Vérifier le chevauchement
            return (debut <= exFin && fin >= exDebut);
        });
    }

    /**
     * Premier exercice dont la période [debStr, finStr] chevauche la proposition (hors excludeId).
     */
    _findOverlappingExerciseAdjacent(list, debStr, finStr, excludeId) {
        const skip = excludeId != null ? String(excludeId) : '';
        for (const ex of list || []) {
            if (!ex?.id || !ex?.dateDebut || !ex?.dateFin) continue;
            if (skip && String(ex.id) === skip) continue;
            const d1 = String(ex.dateDebut).split('T')[0];
            const d2 = String(ex.dateFin).split('T')[0];
            if (debStr <= d2 && finStr >= d1) return ex;
        }
        return null;
    }

    /**
     * Période de l'exercice adjacent (suivant / précédent), décalée si une période identique existe déjà en liste.
     */
    _computeAdjacentExerciseDates(exerciceBase, type) {
        const societe = this.getCurrentSociete();
        const list = societe ? (societe.exercices || []) : [];
        const excludeId = exerciceBase?.id;
        const maxIter = 64;

        if (type === 'suivant') {
            const dateFin = new Date((exerciceBase.dateFin || '').includes('T') ? exerciceBase.dateFin : exerciceBase.dateFin + 'T12:00:00');
            let nouvelleDateDebut = new Date(dateFin);
            nouvelleDateDebut.setDate(nouvelleDateDebut.getDate() + 1);

            for (let iter = 0; iter < maxIter; iter++) {
                const nouvelleDateFin = new Date(nouvelleDateDebut);
                nouvelleDateFin.setFullYear(nouvelleDateFin.getFullYear() + 1);
                nouvelleDateFin.setDate(nouvelleDateFin.getDate() - 1);

                const debStr = this.dateToYYYYMMDD(nouvelleDateDebut);
                const finStr = this.dateToYYYYMMDD(nouvelleDateFin);
                const conflict = this._findOverlappingExerciseAdjacent(list, debStr, finStr, excludeId);
                if (!conflict) {
                    return { nouvelleDateDebut, nouvelleDateFin };
                }
                const cf = new Date((conflict.dateFin || '').includes('T') ? conflict.dateFin : conflict.dateFin + 'T12:00:00');
                nouvelleDateDebut = new Date(cf);
                nouvelleDateDebut.setDate(nouvelleDateDebut.getDate() + 1);
            }
            const nouvelleDateFin = new Date(nouvelleDateDebut);
            nouvelleDateFin.setFullYear(nouvelleDateFin.getFullYear() + 1);
            nouvelleDateFin.setDate(nouvelleDateFin.getDate() - 1);
            return { nouvelleDateDebut, nouvelleDateFin };
        }

        let anchor = new Date((exerciceBase.dateDebut || '').includes('T') ? exerciceBase.dateDebut : exerciceBase.dateDebut + 'T12:00:00');

        for (let iter = 0; iter < maxIter; iter++) {
            const dateDebut = new Date(anchor);
            const nouvelleDateFin = new Date(dateDebut);
            nouvelleDateFin.setDate(nouvelleDateFin.getDate() - 1);
            const nouvelleDateDebut = new Date(nouvelleDateFin);
            nouvelleDateDebut.setFullYear(nouvelleDateDebut.getFullYear() - 1);
            nouvelleDateDebut.setDate(nouvelleDateDebut.getDate() + 1);

            const debStr = this.dateToYYYYMMDD(nouvelleDateDebut);
            const finStr = this.dateToYYYYMMDD(nouvelleDateFin);
            const conflict = this._findOverlappingExerciseAdjacent(list, debStr, finStr, excludeId);
            if (!conflict) {
                return { nouvelleDateDebut, nouvelleDateFin };
            }
            const cd = new Date((conflict.dateDebut || '').includes('T') ? conflict.dateDebut : conflict.dateDebut + 'T12:00:00');
            anchor = cd;
        }

        const dateDebut = new Date(anchor);
        const nouvelleDateFin = new Date(dateDebut);
        nouvelleDateFin.setDate(nouvelleDateFin.getDate() - 1);
        const nouvelleDateDebut = new Date(nouvelleDateFin);
        nouvelleDateDebut.setFullYear(nouvelleDateDebut.getFullYear() - 1);
        nouvelleDateDebut.setDate(nouvelleDateDebut.getDate() + 1);
        return { nouvelleDateDebut, nouvelleDateFin };
    }

    /**
     * Options de recopie équivalentes à l’ancienne case unique « tout sauf associés ».
     */
    getLegacyAdjacentCopyOptions() {
        return {
            juridique: true,
            social: true,
            fiscal: true,
            includeAssocies: false,
            includeEtablissements: true,
            includeParticipations: true,
            includeVehicules: true
        };
    }

    /**
     * Lit les cases à cocher de la modal de confirmation (création suivant / précédent).
     * @returns {Object|null} options pour copierDonneesVersExerciceWithOptions, ou null si rien à copier
     */
    readCopyOptionsFromConfirmModal() {
        const chk = (id) => {
            const el = this._modalGetElementById(id);
            return !!(el && el.checked);
        };
        const jur = chk('eamCopyJur');
        const soc = chk('eamCopySoc');
        const fis = chk('eamCopyFisc');
        if (!jur && !soc && !fis) return null;
        const opts = {
            juridique: jur,
            social: soc,
            fiscal: fis,
            includeAssocies: jur && chk('eamCopyAssoc'),
            includeEtablissements: jur && chk('eamCopyEtab'),
            includeParticipations: jur && chk('eamCopyPart'),
            includeVehicules: jur && chk('eamCopyVeh')
        };
        return opts;
    }

    /**
     * Échapper HTML pour affichage sécurisé dans la modal
     */
    escapeHtml(str) {
        if (str === undefined || str === null) return '';
        const s = String(str);
        return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    /**
     * Obtenir le détail des données d'un exercice (libellé + contenu des champs à copier)
     */
    getDetailDonneesExercice(exercice) {
        const details = {
            juridique: [],
            social: [],
            fiscal: [],
            total: 0
        };
        const j = exercice.juridique || {};
        const s = exercice.social || {};
        const f = exercice.fiscal || {};

        // Juridique (label + valeur)
        if (j.raisonSociale) details.juridique.push({ label: 'Raison Sociale', value: j.raisonSociale });
        if (j.formeJuridique) details.juridique.push({ label: 'Forme Juridique', value: j.formeJuridique });
        if (j.capitalSocial) details.juridique.push({ label: 'Capital Social', value: j.capitalSocial });
        if (j.siret) details.juridique.push({ label: 'SIRET', value: j.siret });
        if (j.adresse || j.codePostal || j.ville) {
            const adresseParts = [j.adresse, j.codePostal, j.ville].filter(Boolean);
            details.juridique.push({ label: 'Adresse complète', value: adresseParts.join(', ') });
        }
        if (j.dateCreation) details.juridique.push({ label: 'Date de création', value: this.formatDateFr(j.dateCreation) });
        if (j.numeroRCS) details.juridique.push({ label: 'Numéro RCS', value: j.numeroRCS });
        if (j.objetSocial) details.juridique.push({ label: 'Objet social', value: j.objetSocial });
        if (j.associes && j.associes.length > 0) {
            details.juridique.push({ label: 'Associés', value: j.associes.length + ' associé(s)' });
        }

        // Social
        if (s.numeroURSSAF) details.social.push({ label: 'Numéro URSSAF', value: s.numeroURSSAF });
        if (s.conventionCollective) details.social.push({ label: 'Convention collective', value: s.conventionCollective });
        if (s.nombreSalaries !== undefined) details.social.push({ label: 'Nombre de salariés', value: String(s.nombreSalaries) });
        if (s.codeIDCC) details.social.push({ label: 'Code IDCC', value: s.codeIDCC });

        // Fiscal
        if (f.numeroTVA) details.fiscal.push({ label: 'Numéro TVA', value: f.numeroTVA });
        if (f.regimeFiscal) details.fiscal.push({ label: 'Régime fiscal', value: f.regimeFiscal });
        if (f.regimeTVA) details.fiscal.push({ label: 'Régime TVA', value: f.regimeTVA });
        if (f.centreImpots) details.fiscal.push({ label: 'Centre des impôts', value: f.centreImpots });

        details.total = details.juridique.length + details.social.length + details.fiscal.length;

        return details;
    }

    /**
     * Afficher modal de confirmation avec récapitulatif
     */
    afficherConfirmationCreationExercice(exerciceBase, nouvelleDateDebut, nouvelleDateFin, type) {
        const dureeNouveau = this.calculerDureeMois(
            nouvelleDateDebut.toISOString().split('T')[0],
            nouvelleDateFin.toISOString().split('T')[0]
        );

        const detailDonnees = this.getDetailDonneesExercice(exerciceBase);
        const direction = type === 'suivant' ? '➡️' : '⬅️';
        const titre = type === 'suivant' ? 'Suivant' : 'Précédent';

        const gradientColor = type === 'suivant' ? '#10b981,#059669' : '#3b82f6,#2563eb';
        const [color1, color2] = gradientColor.split(',');

        this._fermerModal('confirmCreationModal');

        let vueActionsOuverte = false;
        try {
            vueActionsOuverte = typeof getVisibleDashboardViewName === 'function' && getVisibleDashboardViewName() === 'exerciceActions';
        } catch (_) {}
        try {
            window.__finaxisResumeExerciceActionsView = vueActionsOuverte;
            window.__finaxisResumeExerciceActionsDialog = null;
            window.__finaxisSkipRemoveExerciceActionsDialog = false;
        } catch (_) {}
        this._fermerModal('exerciceActionsModal');

        const modalHtml = `
            <div class="modal-overlay" id="confirmCreationModal" onclick="event.target === this && ${this._legacyCloseOnclick('confirmCreationModal')}" style="background: rgba(0, 0, 0, 0.6); backdrop-filter: blur(4px); display: flex; align-items: center; justify-content: center; padding: 20px; overflow-y: auto;${this._usesParentModalMount() ? ' z-index:100300;' : ''}">
                <div class="modal" style="max-width: 900px; width: 100%; max-height: 90vh; border-radius: 24px; overflow: hidden; box-shadow: 0 20px 60px rgba(0, 0, 0, 0.3); display: flex; flex-direction: column;" onclick="event.stopPropagation()">
                    <!-- En-tête amélioré avec gradient -->
                    <div class="modal-header" style="background: linear-gradient(135deg, ${color1} 0%, ${color2} 100%); padding: 28px; color: white; position: relative; overflow: hidden;">
                        <div style="position: absolute; top: -50px; right: -50px; width: 200px; height: 200px; background: rgba(255, 255, 255, 0.1); border-radius: 50%;"></div>
                        <div style="position: absolute; bottom: -30px; left: -30px; width: 150px; height: 150px; background: rgba(255, 255, 255, 0.1); border-radius: 50%;"></div>
                        <div style="display: flex; justify-content: space-between; align-items: center; position: relative; z-index: 1; flex-wrap: wrap; gap: 16px;">
                            <div style="display: flex; align-items: center; gap: 16px; flex: 1;">
                                <div style="font-size: 48px; filter: drop-shadow(0 4px 8px rgba(0,0,0,0.2));">${direction}</div>
                                <div>
                                    <h3 style="margin: 0 0 4px 0; font-size: 24px; font-weight: 700; text-shadow: 0 2px 4px rgba(0,0,0,0.2);">Créer l'Exercice ${titre}</h3>
                                    <p style="margin: 0; font-size: 14px; opacity: 0.95;">Confirmation et récapitulatif</p>
                                </div>
                            </div>
                            <div style="display: flex; justify-content: flex-end;">
                                <button class="modal-close" onclick="${this._legacyCloseOnclick('confirmCreationModal')}" style="display: flex; align-items: center; justify-content: center; gap: 10px; padding: 18px; font-weight: 700; border-radius: 14px; background: rgba(255, 255, 255, 0.2); box-shadow: 0 4px 16px rgba(0, 0, 0, 0.2); transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1); border: 1px solid rgba(255, 255, 255, 0.3); color: white; font-size: 15px; cursor: pointer; backdrop-filter: blur(10px);" onmouseover="this.style.background='rgba(255, 255, 255, 0.3)'; this.style.transform='translateY(-3px) scale(1.02)'; this.style.boxShadow='0 8px 24px rgba(0, 0, 0, 0.3)';" onmouseout="this.style.background='rgba(255, 255, 255, 0.2)'; this.style.transform='translateY(0) scale(1)'; this.style.boxShadow='0 4px 16px rgba(0, 0, 0, 0.2)';"></button>
                            </div>
                        </div>
                    </div>
                    <div class="modal-body" style="padding: 32px; background: linear-gradient(135deg, #ffffff 0%, #f8fafc 100%); overflow-y: auto; flex: 1; min-height: 0;">
                        <!-- Récapitulatif de l'exercice à créer amélioré -->
                        <div style="background: linear-gradient(135deg, #ffffff 0%, #f8fafc 100%); padding: 28px; border-radius: 20px; margin-bottom: 32px; border: 2px solid #e5e7eb; box-shadow: 0 8px 30px rgba(0, 0, 0, 0.08); position: relative; overflow: hidden;">
                            <div style="position: absolute; top: 0; left: 0; right: 0; height: 6px; background: linear-gradient(90deg, ${color1} 0%, ${color2} 100%);"></div>
                            <div style="display: flex; align-items: center; gap: 16px; margin-bottom: 24px;">
                                <div style="width: 64px; height: 64px; background: linear-gradient(135deg, ${color1} 0%, ${color2} 100%); border-radius: 16px; display: flex; align-items: center; justify-content: center; font-size: 32px; box-shadow: 0 8px 16px rgba(0, 0, 0, 0.2);">
                                    📋
                                </div>
                                <div style="flex: 1;">
                                    <h4 style="margin: 0 0 6px 0; font-size: 22px; font-weight: 700; color: var(--text-primary);">Récapitulatif du Nouvel Exercice</h4>
                                    <p style="margin: 0; font-size: 14px; color: var(--text-secondary);">Informations sur l'exercice qui sera créé</p>
                                </div>
                            </div>
                            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 20px;">
                                <div style="padding: 20px; background: linear-gradient(135deg, #f0f9ff 0%, #e0f2fe 100%); border-radius: 14px; border-left: 4px solid #3b82f6;">
                                    <div style="font-size: 11px; color: #64748b; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 8px; font-weight: 600;">📅 Période</div>
                                    <div style="font-size: 16px; font-weight: 700; color: #1e40af; line-height: 1.4;">
                                        ${this.formatDateFr(nouvelleDateDebut)}<br>
                                        <span style="font-size: 14px; color: #64748b;">→</span><br>
                                        ${this.formatDateFr(nouvelleDateFin)}
                                    </div>
                                </div>
                                <div style="padding: 20px; background: linear-gradient(135deg, #f0fdf4 0%, #dcfce7 100%); border-radius: 14px; border-left: 4px solid #10b981;">
                                    <div style="font-size: 11px; color: #64748b; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 8px; font-weight: 600;">⏱️ Durée</div>
                                    <div style="font-size: 18px; font-weight: 700; color: #047857;">${this.formaterDuree(dureeNouveau)}</div>
                                </div>
                                <div style="padding: 20px; background: linear-gradient(135deg, #fef3c7 0%, #fde68a 100%); border-radius: 14px; border-left: 4px solid #f59e0b;">
                                    <div style="font-size: 11px; color: #64748b; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 8px; font-weight: 600;">🔖 Code</div>
                                    <div style="font-size: 18px; font-weight: 700; color: #92400e; font-family: monospace;">EX${nouvelleDateFin.getFullYear()}${String(nouvelleDateFin.getMonth() + 1).padStart(2, '0')}</div>
                                </div>
                                <div style="padding: 20px; background: linear-gradient(135deg, #ecfdf5 0%, #d1fae5 100%); border-radius: 14px; border-left: 4px solid #10b981;">
                                    <div style="font-size: 11px; color: #64748b; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 8px; font-weight: 600;">✅ Statut</div>
                                    <div style="font-size: 16px; font-weight: 700; color: #047857;">Ouvert (actif)</div>
                                </div>
                            </div>
                        </div>

                        <!-- Données de l'Exercice : données à copier vers le nouvel exercice -->
                        <div style="background: linear-gradient(135deg, #ffffff 0%, #f8fafc 100%); padding: 28px; border-radius: 20px; margin-bottom: 32px; border: 2px solid #e5e7eb; box-shadow: 0 8px 30px rgba(0, 0, 0, 0.08); position: relative; overflow: hidden;">
                            <div style="position: absolute; top: 0; left: 0; right: 0; height: 6px; background: linear-gradient(90deg, #667eea 0%, #764ba2 100%);"></div>
                            <div style="display: flex; align-items: center; gap: 16px; margin-bottom: 20px;">
                                <div style="width: 64px; height: 64px; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); border-radius: 16px; display: flex; align-items: center; justify-content: center; font-size: 32px; box-shadow: 0 8px 16px rgba(102, 126, 234, 0.3);">
                                    📊
                                </div>
                                <div style="flex: 1;">
                                    <h4 style="margin: 0 0 4px 0; font-size: 22px; font-weight: 700; color: var(--text-primary);">Données de l'Exercice</h4>
                                    <p style="margin: 0 0 4px 0; font-size: 13px; color: #6366f1; font-weight: 600;">Données à copier vers le nouvel exercice</p>
                                    <p style="margin: 0 0 12px 0; font-size: 14px; color: var(--text-secondary); display: flex; align-items: center; gap: 8px;">
                                        <span>📅</span>
                                        <span>${exerciceBase.codeExercice} — ${this.formatDateFr(exerciceBase.dateDebut)} → ${this.formatDateFr(exerciceBase.dateFin)}</span>
                                    </p>
                                    <button type="button" id="btnVoirDonneesACopier" onclick="var d=document.getElementById('confirmCreationDonneesDetail'); var b=document.getElementById('btnVoirDonneesACopier'); if(d && b){ d.style.display=d.style.display==='none'?'block':'none'; b.innerHTML=d.style.display==='none'?'📋 Voir les données à copier':'📋 Masquer les données à copier'; }" style="display: inline-flex; align-items: center; gap: 8px; padding: 10px 18px; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: white; border: none; border-radius: 12px; font-weight: 600; font-size: 14px; cursor: pointer; box-shadow: 0 2px 8px rgba(102, 126, 234, 0.3); transition: transform 0.2s, box-shadow 0.2s;" onmouseover="this.style.transform='translateY(-1px)'; this.style.boxShadow='0 4px 12px rgba(102, 126, 234, 0.4)';" onmouseout="this.style.transform='translateY(0)'; this.style.boxShadow='0 2px 8px rgba(102, 126, 234, 0.3)';">📋 Voir les données à copier</button>
                                </div>
                            </div>
                            
                            ${detailDonnees.total > 0 ? `
                                <div id="confirmCreationDonneesDetail" style="display: none; margin-top: 8px;">
                                <div style="display: grid; gap: 16px;">
                                    ${detailDonnees.juridique.length > 0 ? `
                                        <div style="padding: 20px; background: linear-gradient(135deg, #f0f9ff 0%, #e0f2fe 100%); border-radius: 12px; border-left: 4px solid #3b82f6; word-wrap: break-word; overflow-wrap: break-word;">
                                            <strong style="color: #1e40af; font-size: 14px; font-weight: 700; display: flex; align-items: center; gap: 8px; margin-bottom: 12px;">
                                                <span>⚖️</span>
                                                <span>Données Juridiques (${detailDonnees.juridique.length})</span>
                                            </strong>
                                            <ul style="margin: 0; padding-left: 20px; font-size: 13px; color: var(--text-secondary); line-height: 1.8; list-style-position: outside; word-wrap: break-word; overflow-wrap: break-word;">
                                                ${detailDonnees.juridique.map(d => `<li style="margin-bottom: 10px; word-break: break-word;"><strong style="color: #1e40af;">${d.label}</strong><span style="color: var(--text-primary);"> : ${this.escapeHtml(d.value)}</span></li>`).join('')}
                                            </ul>
                                        </div>
                                    ` : ''}
                                    ${detailDonnees.social.length > 0 ? `
                                        <div style="padding: 20px; background: linear-gradient(135deg, #f0fdf4 0%, #dcfce7 100%); border-radius: 12px; border-left: 4px solid #10b981; word-wrap: break-word; overflow-wrap: break-word;">
                                            <strong style="color: #047857; font-size: 14px; font-weight: 700; display: flex; align-items: center; gap: 8px; margin-bottom: 12px;">
                                                <span>👷</span>
                                                <span>Données Sociales (${detailDonnees.social.length})</span>
                                            </strong>
                                            <ul style="margin: 0; padding-left: 20px; font-size: 13px; color: var(--text-secondary); line-height: 1.8; list-style-position: outside; word-wrap: break-word; overflow-wrap: break-word;">
                                                ${detailDonnees.social.map(d => `<li style="margin-bottom: 10px; word-break: break-word;"><strong style="color: #047857;">${d.label}</strong><span style="color: var(--text-primary);"> : ${this.escapeHtml(d.value)}</span></li>`).join('')}
                                            </ul>
                                        </div>
                                    ` : ''}
                                    ${detailDonnees.fiscal.length > 0 ? `
                                        <div style="padding: 20px; background: linear-gradient(135deg, #fef3c7 0%, #fde68a 100%); border-radius: 12px; border-left: 4px solid #f59e0b; word-wrap: break-word; overflow-wrap: break-word;">
                                            <strong style="color: #92400e; font-size: 14px; font-weight: 700; display: flex; align-items: center; gap: 8px; margin-bottom: 12px;">
                                                <span>💰</span>
                                                <span>Données Fiscales (${detailDonnees.fiscal.length})</span>
                                            </strong>
                                            <ul style="margin: 0; padding-left: 20px; font-size: 13px; color: var(--text-secondary); line-height: 1.8; list-style-position: outside; word-wrap: break-word; overflow-wrap: break-word;">
                                                ${detailDonnees.fiscal.map(d => `<li style="margin-bottom: 10px; word-break: break-word;"><strong style="color: #92400e;">${d.label}</strong><span style="color: var(--text-primary);"> : ${this.escapeHtml(d.value)}</span></li>`).join('')}
                                            </ul>
                                        </div>
                                    ` : ''}
                                </div>
                                
                                <div style="background: linear-gradient(135deg, #ecfdf5 0%, #d1fae5 100%); padding: 16px; border-radius: 12px; margin-top: 20px; border: 2px solid #10b981;">
                                    <div style="display: flex; align-items: center; gap: 12px;">
                                        <span style="font-size: 24px;">✅</span>
                                        <div>
                                            <strong style="color: #047857; font-size: 15px; display: block; margin-bottom: 2px;">Total : ${detailDonnees.total} donnée(s) disponible(s)</strong>
                                            <span style="font-size: 12px; color: #64748b;">Ces données peuvent être copiées vers le nouvel exercice</span>
                                        </div>
                                    </div>
                                </div>
                                </div>
                            ` : `
                                <div style="background: linear-gradient(135deg, #fffbeb 0%, #fef3c7 100%); padding: 20px; border-radius: 12px; border: 2px solid #f59e0b; display: flex; align-items: center; gap: 12px;">
                                    <span style="font-size: 32px;">⚠️</span>
                                    <div>
                                        <strong style="color: #92400e; font-size: 14px; display: block; margin-bottom: 4px;">Aucune donnée dans l'exercice ${exerciceBase.codeExercice}</strong>
                                        <span style="font-size: 13px; color: #64748b;">Le nouvel exercice sera créé vide</span>
                                    </div>
                                </div>
                            `}
                        </div>

                        <!-- Choix granulaire de reprise des données -->
                        ${detailDonnees.total > 0 ? `
                            <div data-eam-copy-wrap="1" style="background: linear-gradient(135deg, #fffbeb 0%, #fef9f3 100%); padding: 24px; border-radius: 16px; border: 2px solid #f59e0b; margin-bottom: 32px; box-shadow: 0 4px 12px rgba(245, 158, 11, 0.12);">
                                <h4 style="margin: 0 0 8px 0; font-size: 17px; font-weight: 800; color: var(--text-primary);">Reprise des données</h4>
                                <p style="margin: 0 0 18px 0; font-size: 13px; color: var(--text-secondary); line-height: 1.55;">
                                    Séparez les <strong>grands blocs</strong> (juridique, social, fiscal) et, pour le juridique, les <strong>listes liées</strong>.
                                    Les associés restent optionnels — vérifiez la conformité avant de les reporter sur une nouvelle période.
                                </p>
                                <div style="display: flex; flex-direction: column; gap: 14px;">
                                    <label style="display: flex; align-items: flex-start; gap: 12px; cursor: pointer; font-weight: 600; font-size: 14px;">
                                        <input type="checkbox" id="eamCopyJur" checked
                                               style="width: 22px; height: 22px; margin-top: 2px; accent-color: #f59e0b; flex-shrink: 0;"
                                               onchange="(function(w,v){var s=w.querySelectorAll('[data-eam-jur-sub]');for(var i=0;i<s.length;i++){s[i].disabled=!v;}})(this.closest('[data-eam-copy-wrap]'),this.checked);">
                                        <span>⚖️ Bloc <strong>juridique</strong> (fiche société, adresse, capital…)</span>
                                    </label>
                                    <div style="margin-left: 34px; padding-left: 16px; border-left: 3px solid #e2e8f0; display: flex; flex-direction: column; gap: 10px;">
                                        <label style="display: flex; align-items: flex-start; gap: 10px; cursor: pointer; font-size: 13px; color: #475569;">
                                            <input type="checkbox" id="eamCopyAssoc" data-eam-jur-sub style="width: 18px; height: 18px; margin-top: 2px; accent-color: #94a3b8;">
                                            <span>Inclure les <strong>associés</strong> (parts, mandats)</span>
                                        </label>
                                        <label style="display: flex; align-items: flex-start; gap: 10px; cursor: pointer; font-size: 13px; color: #475569;">
                                            <input type="checkbox" id="eamCopyEtab" checked data-eam-jur-sub style="width: 18px; height: 18px; margin-top: 2px; accent-color: #94a3b8;">
                                            <span>Inclure les <strong>établissements secondaires</strong></span>
                                        </label>
                                        <label style="display: flex; align-items: flex-start; gap: 10px; cursor: pointer; font-size: 13px; color: #475569;">
                                            <input type="checkbox" id="eamCopyPart" checked data-eam-jur-sub style="width: 18px; height: 18px; margin-top: 2px; accent-color: #94a3b8;">
                                            <span>Inclure les <strong>participations</strong></span>
                                        </label>
                                        <label style="display: flex; align-items: flex-start; gap: 10px; cursor: pointer; font-size: 13px; color: #475569;">
                                            <input type="checkbox" id="eamCopyVeh" checked data-eam-jur-sub style="width: 18px; height: 18px; margin-top: 2px; accent-color: #94a3b8;">
                                            <span>Inclure les <strong>véhicules</strong></span>
                                        </label>
                                    </div>
                                    <label style="display: flex; align-items: flex-start; gap: 12px; cursor: pointer; font-weight: 600; font-size: 14px;">
                                        <input type="checkbox" id="eamCopySoc" checked style="width: 22px; height: 22px; margin-top: 2px; accent-color: #10b981; flex-shrink: 0;">
                                        <span>👷 Bloc <strong>social</strong> (URSSAF, effectifs, convention…)</span>
                                    </label>
                                    <label style="display: flex; align-items: flex-start; gap: 12px; cursor: pointer; font-weight: 600; font-size: 14px;">
                                        <input type="checkbox" id="eamCopyFisc" checked style="width: 22px; height: 22px; margin-top: 2px; accent-color: #d97706; flex-shrink: 0;">
                                        <span>💰 Bloc <strong>fiscal</strong> (TVA, régime, centre des impôts…)</span>
                                    </label>
                                </div>
                                <p style="margin: 16px 0 0 0; font-size: 12px; color: #64748b;">${detailDonnees.total} donnée(s) récapitulée(s) ci-dessus dans l’exercice ${this.escapeHtml(exerciceBase.codeExercice || '')}. Décochez tout bloc pour créer un exercice vide dans ces domaines.</p>
                            </div>
                        ` : ''}

                        <!-- Avertissement unicité amélioré -->
                        <div style="background: linear-gradient(135deg, #fef2f2 0%, #fee2e2 100%); padding: 20px; border-radius: 16px; border: 2px solid #ef4444; box-shadow: 0 4px 12px rgba(239, 68, 68, 0.15);">
                            <div style="display: flex; align-items: flex-start; gap: 12px;">
                                <span style="font-size: 28px; flex-shrink: 0;">⚠️</span>
                                <div style="flex: 1;">
                                    <strong style="color: #dc2626; font-size: 15px; display: block; margin-bottom: 6px;">Unicité des Périodes</strong>
                                    <p style="margin: 0; font-size: 13px; color: var(--text-secondary); line-height: 1.6;">
                                        Chaque période est unique. Si un exercice existe déjà pour ces dates, la création sera refusée automatiquement.
                                    </p>
                                </div>
                            </div>
                        </div>
                    </div>
                    <div class="modal-footer" style="padding: 24px 32px; border-top: 2px solid #e5e7eb; display: flex; justify-content: flex-end; gap: 16px; background: linear-gradient(135deg, #f8fafc 0%, #ffffff 100%);">
                        <button class="btn btn-secondary" onclick="${this._legacyCloseOnclick('confirmCreationModal')}" style="padding: 14px 28px; border-radius: 14px; font-weight: 700; font-size: 15px; background: white; border: 2px solid #e5e7eb; color: var(--text-primary); transition: all 0.3s ease;" onmouseover="this.style.borderColor='#94a3b8'; this.style.background='#f1f5f9'; this.style.transform='translateY(-2px)';" onmouseout="this.style.borderColor='#e5e7eb'; this.style.background='white'; this.style.transform='translateY(0)';">
                            ✕ Annuler
                        </button>
                        <button class="btn btn-success" onclick="${this._eamRef()}.confirmerCreation('${exerciceBase.id}', '${type}')" style="display: flex; align-items: center; justify-content: center; gap: 10px; padding: 18px 32px; font-weight: 700; border-radius: 14px; background: linear-gradient(135deg, ${color1} 0%, ${color2} 100%); box-shadow: 0 4px 16px rgba(0, 0, 0, 0.2); transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1); border: none; color: white; font-size: 15px; cursor: pointer;" onmouseover="this.style.transform='translateY(-3px) scale(1.02)'; this.style.boxShadow='0 8px 24px rgba(0, 0, 0, 0.3)';" onmouseout="this.style.transform='translateY(0) scale(1)'; this.style.boxShadow='0 4px 16px rgba(0, 0, 0, 0.2)';">
                            <span style="font-size: 22px;">✅</span>
                            <span>Créer l'Exercice ${titre}</span>
                        </button>
                    </div>
                </div>
            </div>
        `;

        this._getModalMountBody().insertAdjacentHTML('beforeend', modalHtml);
    }

    /**
     * Suite du flux après accord utilisateur (création suivant « trop tôt » selon la règle des 15 jours).
     */
    _continuerConfirmationAdjacentPending() {
        const p = this._pendingAdjacentConfirm;
        this._pendingAdjacentConfirm = null;
        if (!p || !p.exerciceBase) return;
        this.afficherConfirmationCreationExercice(p.exerciceBase, p.nouvelleDateDebut, p.nouvelleDateFin, p.type);
    }

    /**
     * Avertissement : exercice suivant hors fenêtre recommandée — permet tout de même de poursuivre.
     */
    afficherAvertissementFenetreCreationSuivante(exerciceBase, nouvelleDateDebut, nouvelleDateFin, diffJours) {
        this._pendingAdjacentConfirm = {
            exerciceBase,
            nouvelleDateDebut,
            nouvelleDateFin,
            type: 'suivant'
        };
        this._fermerModal('eamEarlySuivantWarnModal');
        const close = this._legacyCloseOnclick('eamEarlySuivantWarnModal');
        const escRef = this._eamRef();
        const debutFr = this.formatDateFr(nouvelleDateDebut);
        const modalHtml = `
            <div class="modal-overlay eam-soft-modal" id="eamEarlySuivantWarnModal" onclick="event.target === this && ${close}" style="background: rgba(0, 0, 0, 0.55); backdrop-filter: blur(4px); display: flex; align-items: center; justify-content: center; padding: 20px; overflow-y: auto;${this._usesParentModalMount() ? ' z-index:100300;' : ''}">
                <div class="modal" style="max-width: 520px; width: 100%; border-radius: 20px; overflow: hidden; box-shadow: 0 20px 60px rgba(0, 0, 0, 0.28);" onclick="event.stopPropagation()">
                    <div style="background: linear-gradient(135deg, #f59e0b 0%, #ea580c 100%); padding: 22px 26px; color: white;">
                        <h3 style="margin: 0; font-size: 19px; font-weight: 800;">Création anticipée de l’exercice suivant</h3>
                        <p style="margin: 8px 0 0 0; font-size: 13px; opacity: 0.95;">Recommandation : dans les 15 jours précédant le premier jour de la nouvelle période</p>
                    </div>
                    <div style="padding: 24px 26px; background: #fff;">
                        <p style="margin: 0 0 14px 0; font-size: 14px; line-height: 1.55; color: var(--text-primary);">
                            Le prochain exercice commencerait le <strong>${this.escapeHtml(debutFr)}</strong>, soit dans <strong>${diffJours}</strong> jour(s).
                            En principe l’application vous invite à patienter jusqu’à la fenêtre des 15 jours pour éviter des dossiers ouverts trop tôt.
                        </p>
                        <p style="margin: 0 0 20px 0; font-size: 13px; color: #64748b; line-height: 1.5;">
                            Vous pouvez néanmoins poursuivre : vous verrez ensuite le récapitulatif, les options de <strong>reprise des données</strong>, puis la validation finale.
                        </p>
                        <div style="display: flex; flex-wrap: wrap; gap: 12px; justify-content: flex-end;">
                            <button type="button" class="eam-soft-btn eam-soft-btn--ghost btn btn-secondary" onclick="${close}">Annuler</button>
                            <button type="button" class="eam-soft-btn eam-soft-btn--go btn btn-primary" onclick="${close}; ${escRef}._continuerConfirmationAdjacentPending();">Continuer vers la confirmation</button>
                        </div>
                    </div>
                </div>
            </div>`;
        this._getModalMountBody().insertAdjacentHTML('beforeend', modalHtml);
    }

    /**
     * Confirmer et créer l'exercice
     */
    confirmerCreation(exerciceBaseId, type, copierDonneesExplicit) {
        console.log('✅ Confirmation création exercice', type);
        const societe = this.getCurrentSociete();
        if (!this.currentAdmin || !societe) return;
        const exerciceBase = (societe.exercices || []).find(ex => ex.id === exerciceBaseId);
        if (!exerciceBase) {
            if (typeof alerteManager !== 'undefined') {
                alerteManager.afficherErreur('Erreur : Exercice de base non trouvé');
            } else {
                if (typeof NotificationManager !== 'undefined' && NotificationManager.createNotification) {
                    NotificationManager.createNotification({
                        message: 'Erreur : Exercice de base non trouvé',
                        type: 'error',
                        duration: 5000
                    });
                }
            }
            return;
        }

        let copyOptions = null;
        if (typeof copierDonneesExplicit === 'boolean') {
            copyOptions = copierDonneesExplicit ? this.getLegacyAdjacentCopyOptions() : null;
        } else {
            copyOptions = this.readCopyOptionsFromConfirmModal();
        }

        const { nouvelleDateDebut, nouvelleDateFin } = this._computeAdjacentExerciseDates(exerciceBase, type);

        // Créer l'exercice (dates en format local YYYY-MM-DD pour éviter décalage fuseau)
        const result = dataManager.creerExercice(
            this.currentAdmin.id,
            this.dateToYYYYMMDD(nouvelleDateDebut),
            this.dateToYYYYMMDD(nouvelleDateFin)
        );

        if (!result.success) {
            if (typeof alerteManager !== 'undefined') {
                alerteManager.afficherErreur('Erreur : ' + result.error);
            } else {
                if (typeof NotificationManager !== 'undefined' && NotificationManager.createNotification) {
                    NotificationManager.createNotification({
                        message: 'Erreur : ' + result.error,
                        type: 'error',
                        duration: 5000
                    });
                }
            }
            return;
        }

        if (copyOptions) {
            this.copierDonneesVersExerciceWithOptions(exerciceBase, result.exercice, copyOptions);
        }

        try {
            window.__finaxisResumeExerciceActionsDialog = null;
            window.__finaxisResumeExerciceActionsView = false;
        } catch (_) {}
        this._fermerModal('confirmCreationModal');
        this._fermerModal('exerciceActionsModal');

        const message = copyOptions
            ? `✅ Exercice ${result.exercice.codeExercice} créé — données reprises selon vos choix.`
            : `✅ Exercice ${result.exercice.codeExercice} créé (sans reprise de données).`;
        
        this.afficherNotification(message, 'success');

        setTimeout(() => {
            if (typeof window.refreshCompanyData === 'function') {
                try {
                    window.refreshCompanyData();
                } catch (_) {}
            } else if (typeof window.refreshCurrentView === 'function') {
                window.refreshCurrentView();
            } else {
                location.reload();
            }
        }, 1500);
    }

    /**
     * Copier toutes les données d'un exercice vers un autre
     */
    copierDonneesVersExercice(source, destination) {
        console.log('📋 Copie des données...', source.codeExercice, '→', destination.codeExercice);

        // Copier juridique (sauf associés)
        const champsAIgnorer = ['associes', 'nombreAssocies', 'dateFinSociete'];
        for (const champ in source.juridique) {
            if (!champsAIgnorer.includes(champ) && source.juridique[champ]) {
                destination.juridique[champ] = source.juridique[champ];
            }
        }

        // Copier social
        for (const champ in source.social) {
            if (source.social[champ]) {
                destination.social[champ] = source.social[champ];
            }
        }

        // Copier fiscal
        for (const champ in source.fiscal) {
            if (source.fiscal[champ]) {
                destination.fiscal[champ] = source.fiscal[champ];
            }
        }

        // Sauvegarde automatique globale
        if (typeof window.dataManager !== 'undefined' && typeof window.dataManager.saveToLocalStorage === 'function') {
            window.dataManager.saveToLocalStorage();
        }
        console.log('✅ Données copiées et sauvegardées');
    }

    /**
     * Copie ciblée des données d'un exercice vers un autre avec options
     * @param {Object} source - Exercice source
     * @param {Object} destination - Exercice destination
     * @param {Object} options - { juridique, social, fiscal, includeAssocies, includeEtablissements, includeParticipations, selectedAssociesIndices, selectedEtablissementsIndices, selectedParticipationsIndices }
     * @returns {boolean} succès
     */
    copierDonneesVersExerciceWithOptions(source, destination, options) {
        if (!source || !destination || !options) return false;
        const {
            juridique = true, social = true, fiscal = true,
            includeAssocies = false, includeEtablissements = false, includeParticipations = false, includeVehicules = false,
            selectedAssociesIndices = null, selectedEtablissementsIndices = null, selectedParticipationsIndices = null, selectedVehiculesIndices = null
        } = options;

        const champsJuridiqueAIgnorer = ['dateFinSociete'];
        if (!includeAssocies) champsJuridiqueAIgnorer.push('associes', 'nombreAssocies', 'associesEnAttente');
        if (!includeEtablissements) champsJuridiqueAIgnorer.push('etablissementsSecondaires', 'enableEtablissements', 'nombreEtablissements', 'etablissementsEnAttente');
        if (!includeParticipations) champsJuridiqueAIgnorer.push('participations', 'enableParticipations', 'nombreParticipations', 'participationsEnAttente');
        if (!includeVehicules) champsJuridiqueAIgnorer.push('vehicules', 'vehiculeUtilisateur');

        if (juridique && source.juridique) {
            for (const champ in source.juridique) {
                if (champsJuridiqueAIgnorer.includes(champ)) continue;
                const val = source.juridique[champ];
                if (val === undefined || val === null) continue;
                if (Array.isArray(val)) {
                    destination.juridique[champ] = JSON.parse(JSON.stringify(val));
                } else if (typeof val === 'object' && val !== null) {
                    destination.juridique[champ] = JSON.parse(JSON.stringify(val));
                } else {
                    destination.juridique[champ] = val;
                }
            }
            if (includeAssocies && source.juridique.associes) {
                const arr = source.juridique.associes;
                const indices = Array.isArray(selectedAssociesIndices)
                    ? selectedAssociesIndices.filter(i => i >= 0 && i < arr.length).sort((a, b) => a - b)
                    : arr.map((_, i) => i);
                const selected = indices.map(i => arr[i]).filter(Boolean);
                const AssocieClass = typeof window !== 'undefined' && window.Associe && typeof window.Associe.fromJSON === 'function' ? window.Associe : null;
                destination.juridique.associes = selected.map(function(a) {
                    var plain = a && (typeof a.toJSON === 'function' ? a.toJSON() : a);
                    var obj = plain ? JSON.parse(JSON.stringify(plain)) : null;
                    return AssocieClass && obj ? AssocieClass.fromJSON(obj) : obj;
                }).filter(Boolean);
                if (!Array.isArray(destination.juridique.associes)) destination.juridique.associes = [];
                destination.juridique.nombreAssocies = destination.juridique.associes.length;
            }
            if (includeEtablissements && source.juridique.etablissementsSecondaires) {
                const arr = source.juridique.etablissementsSecondaires;
                const indices = Array.isArray(selectedEtablissementsIndices)
                    ? selectedEtablissementsIndices.filter(i => i >= 0 && i < arr.length).sort((a, b) => a - b)
                    : arr.map((_, i) => i);
                destination.juridique.etablissementsSecondaires = indices.map(i => JSON.parse(JSON.stringify(arr[i]))).filter(Boolean);
                destination.juridique.nombreEtablissements = destination.juridique.etablissementsSecondaires.length;
            }
            if (includeParticipations && source.juridique.participations) {
                const arr = source.juridique.participations;
                const indices = Array.isArray(selectedParticipationsIndices)
                    ? selectedParticipationsIndices.filter(i => i >= 0 && i < arr.length).sort((a, b) => a - b)
                    : arr.map((_, i) => i);
                destination.juridique.participations = indices.map(i => JSON.parse(JSON.stringify(arr[i]))).filter(Boolean);
                destination.juridique.nombreParticipations = destination.juridique.participations.length;
            }
            if (includeVehicules && source.juridique.vehicules) {
                const arr = source.juridique.vehicules;
                const indices = Array.isArray(selectedVehiculesIndices)
                    ? selectedVehiculesIndices.filter(i => i >= 0 && i < arr.length).sort((a, b) => a - b)
                    : arr.map((_, i) => i);
                const VehiculeClass = typeof window !== 'undefined' && window.Vehicule && typeof window.Vehicule.fromJSON === 'function' ? window.Vehicule : null;
                destination.juridique.vehicules = indices.map(function(i) {
                    const v = arr[i];
                    const plain = v && (typeof v.toJSON === 'function' ? v.toJSON() : v);
                    const obj = plain ? JSON.parse(JSON.stringify(plain)) : null;
                    return VehiculeClass && obj ? VehiculeClass.fromJSON(obj) : obj;
                }).filter(Boolean);
                if (!Array.isArray(destination.juridique.vehicules)) destination.juridique.vehicules = [];
            }
        }
        if (social && source.social) {
            for (const champ in source.social) {
                if (source.social[champ]) destination.social[champ] = source.social[champ];
            }
        }
        if (fiscal && source.fiscal) {
            for (const champ in source.fiscal) {
                if (source.fiscal[champ]) destination.fiscal[champ] = source.fiscal[champ];
            }
        }

        if (typeof window.dataManager !== 'undefined' && typeof window.dataManager.saveToLocalStorage === 'function') {
            window.dataManager.saveToLocalStorage();
        }
        console.log('✅ Copie ciblée effectuée et sauvegardée');
        return true;
    }

    /**
     * Supprime les données (juridique/social/fiscal) d'un exercice selon les options
     * @param {Object} exercice - Exercice cible
     * @param {Object} options - { juridique: boolean, social: boolean, fiscal: boolean }
     * @returns {boolean} succès
     */
    supprimerDonneesExercice(exercice, options) {
        if (!exercice || !options) return false;
        const { juridique = false, social = false, fiscal = false } = options;

        const viderObjet = (obj) => {
            if (!obj || typeof obj !== 'object') return;
            for (const k of Object.keys(obj)) obj[k] = '';
        };

        if (juridique && exercice.juridique) viderObjet(exercice.juridique);
        if (social && exercice.social) viderObjet(exercice.social);
        if (fiscal && exercice.fiscal) viderObjet(exercice.fiscal);

        if (typeof window.dataManager !== 'undefined' && typeof window.dataManager.saveToLocalStorage === 'function') {
            window.dataManager.saveToLocalStorage();
        }
        console.log('✅ Données supprimées et sauvegardées');
        return true;
    }

    /**
     * Formater la durée pour affichage
     */
    formaterDuree(mois) {
        if (mois === 12) return '12 mois (1 an)';
        if (mois === 24) return '24 mois (2 ans)';
        if (mois % 12 === 0) return `${mois} mois (${mois/12} ans)`;
        return `${mois} mois`;
    }

    /**
     * Clôturer un exercice
     */
    cloturerExercice(exerciceId) {
        console.log('🔒 Clôture exercice:', exerciceId);
        const societe = this.getCurrentSociete();
        if (!this.currentAdmin || !societe) {
            return { success: false, error: 'Société non trouvée' };
        }

        const exercice = (societe.exercices || []).find(ex => ex.id === exerciceId);
        if (!exercice) {
            return { success: false, error: 'Exercice non trouvé' };
        }

        if (exercice.statut === 'cloture') {
            return { success: false, error: 'Exercice déjà clôturé' };
        }

        // Vérifier que ce n'est pas l'exercice actif
        if (societe.exerciceActifId === exerciceId) {
            // Si c'est le seul exercice, on ne peut pas le clôturer
            if ((societe.exercices || []).length === 1) {
                return { success: false, error: 'Impossible de clôturer le seul exercice actif' };
            }
            
            // Sinon, changer l'exercice actif avant de clôturer
            const ouverts = societe.getExercicesOuverts();
            const autreExercice = ouverts.find(ex => ex.id !== exerciceId);
            
            if (autreExercice) {
                societe.exerciceActifId = autreExercice.id;
            }
        }

        exercice.statut = 'cloture';
        // Sauvegarde automatique globale

        console.log('✅ Exercice clôturé');
        return { success: true, exercice };
    }

    /**
     * Déclôturer un exercice
     */
    decloturerExercice(exerciceId) {
        console.log('🔓 Déclôture exercice:', exerciceId);
        const societe = this.getCurrentSociete();
        if (!this.currentAdmin || !societe) {
            return { success: false, error: 'Société non trouvée' };
        }

        const exercice = (societe.exercices || []).find(ex => ex.id === exerciceId);
        if (!exercice) {
            return { success: false, error: 'Exercice non trouvé' };
        }

        if (exercice.statut !== 'cloture') return { success: false, error: 'Exercice déjà ouvert' };

        exercice.setStatutDossier('en_cours');
        if (typeof dataManager !== 'undefined') {
            dataManager.saveToLocalStorage();
        }
        console.log('✅ Exercice déclôturé');
        return { success: true, exercice };
    }

    /**
     * Créer l'exercice suivant (chronologique)
     */
    creerExerciceSuivant(exerciceId) {
        console.log('➡️ Préparation exercice suivant:', exerciceId);
        const societe = this.getCurrentSociete();
        if (!this.currentAdmin || !societe) {
            return { success: false, error: 'Société non trouvée' };
        }

        const exerciceBase = (societe.exercices || []).find(ex => ex.id === exerciceId);
        if (!exerciceBase) {
            return { success: false, error: 'Exercice de base non trouvé' };
        }

        // Vérifier que la complétion est à 100%
        const tauxCompletion = this.calculerTauxCompletion(exerciceBase);
        if (tauxCompletion < 100) {
            this.afficherMessageCompletionIncomplete(tauxCompletion, 'suivant');
            return {
                success: false,
                error: `Complétion incomplète (${Math.round(tauxCompletion)}%)`,
                completionModalShown: true
            };
        }

        const { nouvelleDateDebut, nouvelleDateFin } = this._computeAdjacentExerciseDates(exerciceBase, 'suivant');

        const aujourdhui = new Date();
        aujourdhui.setHours(0, 0, 0, 0);
        const debutNormalise = new Date(nouvelleDateDebut.getFullYear(), nouvelleDateDebut.getMonth(), nouvelleDateDebut.getDate());
        const diffJours = Math.ceil((debutNormalise.getTime() - aujourdhui.getTime()) / (24 * 60 * 60 * 1000));
        if (!this._estPeriodeSansDelai15JoursExerciceSuivant() && diffJours > 15) {
            this.afficherAvertissementFenetreCreationSuivante(exerciceBase, nouvelleDateDebut, nouvelleDateFin, diffJours);
            return { success: true, needsConfirmation: true };
        }

        // Vérifier l'unicité de la période (dates en local pour éviter décalage fuseau)
        const strDebutSuiv = this.dateToYYYYMMDD(nouvelleDateDebut);
        const strFinSuiv = this.dateToYYYYMMDD(nouvelleDateFin);
        const periodeExiste = this.verifierUnicitePeriode(strDebutSuiv, strFinSuiv);

        if (periodeExiste) {
            return { success: false, error: 'Un exercice existe déjà pour cette période' };
        }

        // Afficher modal de confirmation avec récapitulatif
        this.afficherConfirmationCreationExercice(
            exerciceBase,
            nouvelleDateDebut,
            nouvelleDateFin,
            'suivant'
        );

        return { success: true, needsConfirmation: true };
    }

    /**
     * Évalue la création d'un exercice précédent (logique métier seule, sans UI).
     * @returns {Object} ok true + champs affichables, ou ok false + error / completionIncomplete
     */
    evaluerCreationExercicePrecedent(exerciceId) {
        this.syncCurrentAdmin();
        const societe = this.getCurrentSociete();
        if (!this.currentAdmin || !societe) {
            return { ok: false, error: 'Société non trouvée' };
        }

        const exercices = societe.getTousLesExercices ? societe.getTousLesExercices() : (societe.exercices || []);
        if (exercices.length !== 1) {
            return { ok: false, error: 'La création de l\'exercice précédent n\'est disponible que lorsqu\'un seul exercice est défini.' };
        }

        const exerciceBase = (societe.exercices || []).find(ex => ex.id === exerciceId);
        if (!exerciceBase) {
            return { ok: false, error: 'Exercice de base non trouvé' };
        }

        const tauxCompletion = this.calculerTauxCompletion(exerciceBase);
        if (tauxCompletion < 100) {
            return {
                ok: false,
                error: `Complétion incomplète (${Math.round(tauxCompletion)}%)`,
                completionIncomplete: true,
                tauxCompletion,
                exerciceBase
            };
        }

        const { nouvelleDateDebut, nouvelleDateFin } = this._computeAdjacentExerciseDates(exerciceBase, 'precedent');

        if (nouvelleDateDebut >= nouvelleDateFin) {
            return { ok: false, error: 'Impossible de calculer une période d\'exercice précédente valide.' };
        }

        const strDebut = this.dateToYYYYMMDD(nouvelleDateDebut);
        const strFin = this.dateToYYYYMMDD(nouvelleDateFin);
        if (this.verifierUnicitePeriode(strDebut, strFin)) {
            return { ok: false, error: 'Un exercice existe déjà pour cette période', periodePrise: true };
        }

        const dureeMois = this.calculerDureeMois(
            nouvelleDateDebut.toISOString().split('T')[0],
            nouvelleDateFin.toISOString().split('T')[0]
        );
        const detailDonnees = this.getDetailDonneesExercice(exerciceBase);
        const y = nouvelleDateFin.getFullYear();
        const m = String(nouvelleDateFin.getMonth() + 1).padStart(2, '0');
        const codePropose = `EX${y}${m}`;

        return {
            ok: true,
            exerciceBase,
            nouvelleDateDebut,
            nouvelleDateFin,
            dureeMois,
            detailDonnees,
            codePropose,
            tauxCompletion
        };
    }

    /**
     * Créer l'exercice précédent (chronologique) — API programmatique avec modale de confirmation legacy.
     */
    creerExercicePrecedent(exerciceId) {
        console.log('⬅️ Préparation exercice précédent:', exerciceId);
        const ev = this.evaluerCreationExercicePrecedent(exerciceId);
        if (!ev.ok) {
            if (ev.completionIncomplete && ev.tauxCompletion != null) {
                this.afficherMessageCompletionIncomplete(ev.tauxCompletion, 'precedent');
                return {
                    success: false,
                    error: ev.error,
                    completionModalShown: true
                };
            }
            return { success: false, error: ev.error || 'Impossible de préparer l\'exercice précédent.' };
        }
        this.afficherConfirmationCreationExercice(ev.exerciceBase, ev.nouvelleDateDebut, ev.nouvelleDateFin, 'precedent');
        return { success: true, needsConfirmation: true };
    }

    /**
     * HTML du panneau « Actions sur l'exercice » (vue ou rendu réutilisable).
     * @returns {string}
     */
    buildActionsExercicePanelHTML(exerciceId) {
        this.syncCurrentAdmin();
        const societe = this.getCurrentSociete();
        if (!this.currentAdmin || !societe) return '';
        const exercice = (societe.exercices || []).find(ex => ex.id === exerciceId);
        if (!exercice) return '';

        const estActif = societe.exerciceActifId === exerciceId;
        const estCloture = exercice.statut === 'cloture';
        const statutLabel = typeof exercice.getStatutDossierLabel === 'function' ? exercice.getStatutDossierLabel() : (estCloture ? 'Clôturé' : 'En cours');
        const statutEsc = this.escapeHtml(statutLabel);
        const codeEsc = this.escapeHtml(exercice.codeExercice || '');
        const nbExercices = societe.getTousLesExercices().length;
        const peutSupprimer = nbExercices > 1;

        const { nouvelleDateDebut: suivDateDebut, nouvelleDateFin: suivDateFin } = this._computeAdjacentExerciseDates(exercice, 'suivant');
        const suivDebutFr = this.formatDateFr(suivDateDebut);
        const suivFinFr = this.formatDateFr(suivDateFin);
        const aujourdhuiMenu = new Date();
        aujourdhuiMenu.setHours(0, 0, 0, 0);
        const debutSuivNormalise = new Date(suivDateDebut.getFullYear(), suivDateDebut.getMonth(), suivDateDebut.getDate());
        const diffJoursSuiv = Math.ceil((debutSuivNormalise.getTime() - aujourdhuiMenu.getTime()) / (24 * 60 * 60 * 1000));
        const suivantHorsFenetre15 = !this._estPeriodeSansDelai15JoursExerciceSuivant() && diffJoursSuiv > 15;

        const montrerBlocPrecedent = nbExercices === 1;
        let precDebutFr = '';
        let precFinFr = '';
        let peutCreerExercicePrecedent = false;
        if (montrerBlocPrecedent) {
            const { nouvelleDateDebut: precDateDebut, nouvelleDateFin: precDateFin } = this._computeAdjacentExerciseDates(exercice, 'precedent');
            precDebutFr = this.formatDateFr(precDateDebut);
            precFinFr = this.formatDateFr(precDateFin);
            const strPrecD = this.dateToYYYYMMDD(precDateDebut);
            const strPrecF = this.dateToYYYYMMDD(precDateFin);
            peutCreerExercicePrecedent = precDateDebut < precDateFin && !this.verifierUnicitePeriode(strPrecD, strPrecF);
        }

        return `
            <div class="finaxis-exercice-actions-panel finaxis-exercice-actions-vue-panel" style="width: 100%; max-width: none; margin: 0; border-radius: 16px; overflow: hidden; border: 1px solid #e2e8f0; box-shadow: 0 10px 40px rgba(0,0,0,0.08); background: #fff; display: flex; flex-direction: column; min-height: 0;">
                <header style="background: linear-gradient(160deg, #4f46e5 0%, #6366f1 50%, #7c3aed 100%); padding: 24px 28px; color: white; position: relative; overflow: hidden;">
                    <div style="position: absolute; top: -60px; right: -60px; width: 180px; height: 180px; background: rgba(255,255,255,0.08); border-radius: 50%;"></div>
                    <div style="position: absolute; bottom: -40px; left: -40px; width: 140px; height: 140px; background: rgba(255,255,255,0.06); border-radius: 50%;"></div>
                    <div style="display: flex; justify-content: space-between; align-items: flex-start; position: relative; z-index: 1;">
                        <div style="display: flex; align-items: center; gap: 14px;">
                            <div style="width: 44px; height: 44px; background: rgba(255,255,255,0.2); border-radius: 12px; display: flex; align-items: center; justify-content: center; font-size: 22px; backdrop-filter: blur(8px);">📊</div>
                            <div>
                                <h2 id="exerciceActionsVueTitle" style="margin: 0 0 2px 0; font-size: 20px; font-weight: 700; letter-spacing: -0.02em;">Actions sur l'exercice</h2>
                                <p style="margin: 0; font-size: 13px; opacity: 0.9;">${codeEsc}</p>
                            </div>
                        </div>
                        <button type="button" class="eam-header-close modal-close" onclick="if(typeof showView==='function')showView('exercices');" title="Retour aux exercices" aria-label="Fermer et retourner aux exercices">×</button>
                    </div>
                </header>
                <div style="padding: 28px; overflow-y: auto; flex: 1; min-height: 0; background: #f8fafc;">
                    <section style="background: #fff; border-radius: 16px; padding: 20px 22px; margin-bottom: 24px; border: 1px solid #e2e8f0; box-shadow: 0 1px 3px rgba(0,0,0,0.04);">
                        <div style="display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 12px;">
                            <div style="display: flex; align-items: center; gap: 14px;">
                                <div style="width: 48px; height: 48px; background: linear-gradient(135deg, #eef2ff 0%, #e0e7ff 100%); border-radius: 12px; display: flex; align-items: center; justify-content: center; font-size: 24px;">📋</div>
                                <div>
                                    <div style="font-size: 17px; font-weight: 700; color: #1e293b;">${codeEsc}</div>
                                    <div style="font-size: 13px; color: #64748b; margin-top: 2px;">${this.formatDateFr(exercice.dateDebut)} → ${this.formatDateFr(exercice.dateFin)}</div>
                                </div>
                            </div>
                            <div style="display: flex; flex-wrap: wrap; gap: 8px;">
                                ${estActif ? '<span style="display: inline-flex; align-items: center; gap: 4px; padding: 6px 12px; background: #059669; color: white; border-radius: 8px; font-size: 12px; font-weight: 600;">⭐ Actif</span>' : ''}
                                ${estCloture ? '<span style="display: inline-flex; align-items: center; gap: 4px; padding: 6px 12px; background: #dc2626; color: white; border-radius: 8px; font-size: 12px; font-weight: 600;">🔒 Clôturé</span>' : (!estActif ? '<span style="display: inline-flex; align-items: center; gap: 4px; padding: 6px 12px; background: #2563eb; color: white; border-radius: 8px; font-size: 12px; font-weight: 600;">' + statutEsc + '</span>' : '<span style="display: inline-flex; align-items: center; gap: 4px; padding: 6px 12px; background: #0ea5e9; color: white; border-radius: 8px; font-size: 12px; font-weight: 600;">' + statutEsc + '</span>')}
                            </div>
                        </div>
                        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-top: 16px; padding-top: 16px; border-top: 1px solid #f1f5f9;">
                            <div style="padding: 12px 14px; background: #f0f9ff; border-radius: 10px; border-left: 3px solid #0ea5e9;">
                                <div style="font-size: 10px; color: #64748b; text-transform: uppercase; letter-spacing: 0.05em; margin-bottom: 4px; font-weight: 600;">Durée</div>
                                <div style="font-size: 16px; font-weight: 700; color: #0369a1;">${this.formaterDuree(this.calculerDureeMois(exercice.dateDebut, exercice.dateFin))}</div>
                            </div>
                            <div style="padding: 12px 14px; background: #f0fdf4; border-radius: 10px; border-left: 3px solid #22c55e;">
                                <div style="font-size: 10px; color: #64748b; text-transform: uppercase; letter-spacing: 0.05em; margin-bottom: 4px; font-weight: 600;">Statut</div>
                                <div style="font-size: 16px; font-weight: 700; color: #15803d;">${statutEsc}</div>
                            </div>
                        </div>
                    </section>
                    <section style="margin-bottom: 24px;">
                        <h3 style="margin: 0 0 12px 0; font-size: 12px; font-weight: 700; color: #64748b; text-transform: uppercase; letter-spacing: 0.06em;">Actions principales</h3>
                        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 14px;">
                            <button type="button" class="eam-btn eam-btn--primary eam-btn--block btn btn-primary" onclick="${this._eamRef()}.actionModifierExercice('${exerciceId}')"><span aria-hidden="true">✏️</span> Modifier l’exercice</button>
                            ${!estCloture ? `
                            <button type="button" class="eam-btn eam-btn--danger eam-btn--block btn btn-danger" onclick="${this._eamRef()}.actionCloturerExercice('${exerciceId}')"><span aria-hidden="true">🔒</span> Clôturer</button>
                            ` : `
                            <button type="button" class="eam-btn eam-btn--success eam-btn--block btn btn-success" onclick="${this._eamRef()}.actionDecloturerExercice('${exerciceId}')"><span aria-hidden="true">🔓</span> Déclôturer</button>
                            `}
                        </div>
                    </section>
                    <section style="margin-bottom: 24px;">
                        <h3 style="margin: 0 0 8px 0; font-size: 12px; font-weight: 700; color: #64748b; text-transform: uppercase; letter-spacing: 0.06em;">Enchaînement des exercices</h3>
                        <p style="margin: 0 0 18px 0; font-size: 13px; color: #64748b; line-height: 1.55;">
                            Le <strong>suivant</strong> commence le lendemain de la fin de l’exercice affiché. Le <strong>précédent</strong> ajoute la période immédiatement avant votre tout premier exercice — réservé au cas où la société n’a encore qu’<strong>un seul</strong> exercice en base.
                            Après validation, vous choisissez précisément quelles données <strong>reprendre</strong> (juridique, social, fiscal et sous-listes).
                        </p>
                        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 16px;">
                            <div style="background: #fff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 18px 18px 16px 18px; box-shadow: 0 1px 3px rgba(0,0,0,0.05); display: flex; flex-direction: column; gap: 12px;">
                                <div style="display: flex; align-items: center; gap: 10px;">
                                    <span style="font-size: 22px;">➡️</span>
                                    <span style="font-weight: 800; font-size: 15px; color: #0f172a;">Exercice suivant</span>
                                </div>
                                <div style="font-size: 13px; font-weight: 600; color: #334155;">${suivDebutFr} → ${suivFinFr}</div>
                                ${suivantHorsFenetre15 ? `
                                <div style="font-size: 12px; color: #9a3412; background: #fff7ed; border: 1px solid #fdba74; border-radius: 10px; padding: 10px 12px; line-height: 1.45;">
                                    La recommandation métier est d’attendre d’être à ≤ 15 jours du début (${suivDebutFr}) — soit encore environ <strong>${diffJoursSuiv}</strong> jour(s). Vous pourrez toutefois <strong>confirmer une création anticipée</strong> après lecture de l’avertissement.
                                </div>
                                ` : `
                                <div style="font-size: 12px; color: #166534; background: #f0fdf4; border: 1px solid #86efac; border-radius: 10px; padding: 10px 12px; line-height: 1.45;">
                                    Échéance du début du suivant dans les délais habituellement recommandés, ou période de tolérance côté application — le flux reste identique (contrôle 100&nbsp;% puis options de reprise).
                                </div>
                                `}
                                <button type="button" class="eam-btn eam-btn--follow eam-btn--block eam-btn--stack-col btn btn-outline" onclick="${this._eamRef()}.actionCreerExerciceSuivant('${exerciceId}')" style="margin-top: auto;">
                                    <span class="eam-btn__label">Préparer la création du suivant</span>
                                    <span class="eam-btn__hint">Complétion 100&nbsp;% · puis choix des données à reprendre</span>
                                </button>
                            </div>
                            <div style="background: #fff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 18px 18px 16px 18px; box-shadow: 0 1px 3px rgba(0,0,0,0.05); display: flex; flex-direction: column; gap: 12px;">
                                <div style="display: flex; align-items: center; gap: 10px;">
                                    <span style="font-size: 22px;">⬅️</span>
                                    <span style="font-weight: 800; font-size: 15px; color: #0f172a;">Exercice précédent</span>
                                </div>
                                ${montrerBlocPrecedent ? `
                                    ${peutCreerExercicePrecedent ? `
                                        <div style="font-size: 13px; font-weight: 600; color: #334155;">${precDebutFr} → ${precFinFr}</div>
                                        <p style="margin: 0; font-size: 12px; color: #64748b; line-height: 1.45;">Une fois créé, l’exercice actuel devient le deuxième de la liste ; même logique de reprise des données à la confirmation.</p>
                                        <button type="button" class="eam-btn eam-btn--previous eam-btn--block eam-btn--stack-col btn btn-outline" onclick="${this._eamRef()}.actionCreerExercicePrecedent('${exerciceId}')" style="margin-top: auto;">
                                            <span class="eam-btn__label">Préparer la création du précédent</span>
                                            <span class="eam-btn__hint">Complétion 100&nbsp;% · même écran de confirmation que le suivant</span>
                                        </button>
                                    ` : `
                                        <p style="margin: 0; font-size: 13px; color: #64748b;">Période calculée ${precDebutFr} → ${precFinFr} : déjà occupée ou invalide — aucune création possible.</p>
                                    `}
                                ` : `
                                    <p style="margin: 0; font-size: 13px; color: #64748b; line-height: 1.5;">
                                        Vous avez déjà <strong>${nbExercices}</strong> exercice(s). Ajoutez un précédent uniquement lorsque la société ne contient qu’un exercice (première année à rattacher avant la période déjà saisie).
                                    </p>
                                `}
                            </div>
                        </div>
                    </section>
                    ${!estActif && !estCloture ? `
                    <section style="margin-bottom: 24px;">
                        <h3 style="margin: 0 0 12px 0; font-size: 12px; font-weight: 700; color: #64748b; text-transform: uppercase; letter-spacing: 0.06em;">Autres actions</h3>
                        <button type="button" class="eam-btn eam-btn--amber-outline eam-btn--block btn btn-outline" onclick="${this._eamRef()}.actionDefinirActif('${exerciceId}')"><span aria-hidden="true">⭐</span> Définir comme exercice actif</button>
                    </section>
                    ` : ''}
                    ${peutSupprimer ? `
                    <section style="padding-top: 20px; border-top: 1px solid #fee2e2; background: #fef2f2; margin: 0; padding: 20px 24px 24px 24px;">
                        <h3 style="margin: 0 0 12px 0; font-size: 12px; font-weight: 700; color: #b91c1c; text-transform: uppercase; letter-spacing: 0.06em;">Zone dangereuse</h3>
                        <button type="button" class="eam-btn eam-btn--destructive-soft eam-btn--block btn" onclick="${this._eamRef()}.actionSupprimerExercice('${exerciceId}')"><span aria-hidden="true">🗑️</span> Supprimer cet exercice</button>
                    </section>
                    ` : `
                    <section style="padding-top: 20px; border-top: 1px solid #e2e8f0;">
                        <p style="font-size: 12px; color: #64748b; margin: 0;">⚠️ La suppression n'est pas possible : il doit rester au moins un exercice.</p>
                    </section>
                    `}
                </div>
                <footer style="padding: 16px 28px; border-top: 1px solid #e2e8f0; background: #fff; display: flex; justify-content: flex-end;">
                    <button type="button" class="eam-btn eam-btn--muted-footer btn btn-secondary" onclick="if(typeof showView==='function')showView('exercices');">← Retour à la liste des exercices</button>
                </footer>
            </div>
        `;
    }

    /**
     * Ouvre la vue « Actions sur l'exercice » (remplace l'ancienne modale dialog).
     */
    afficherMenuExercice(exerciceId, event) {
        if (event) event.stopPropagation();
        const societe = this.getCurrentSociete();
        if (!this.currentAdmin || !societe) return;
        const exercice = (societe.exercices || []).find(ex => ex.id === exerciceId);
        if (!exercice) return;

        try {
            sessionStorage.setItem('finaxis_exercice_actions_id', String(exerciceId || ''));
        } catch (_) {}
        try {
            window.__finaxisExerciceActionsTargetId = String(exerciceId || '');
        } catch (_) {}
        this._fermerModal('exerciceActionsModal');
        if (typeof showView === 'function') {
            showView('exerciceActions');
        }
    }

    /**
     * Action : Modifier l'exercice
     */
    actionModifierExercice(exerciceId) {
        const societe = this.getCurrentSociete();
        if (!this.currentAdmin || !societe) return;
        const exercice = (societe.exercices || []).find(ex => ex.id === exerciceId);
        if (!exercice) return;

        const estCloture = exercice.statut === 'cloture';
        const estPremier = (societe.exercices || []).length > 0 && 
                          societe.exercices[0].id === exerciceId;

        // Vérifier si on peut modifier
        if (estCloture && !estPremier) {
            if (typeof alerteManager !== 'undefined') {
                alerteManager.afficherErreur('⚠️ Impossible de modifier un exercice clôturé qui n\'est pas le premier exercice.');
            } else {
                if (typeof NotificationManager !== 'undefined' && NotificationManager.createNotification) {
                    NotificationManager.createNotification({
                        message: '⚠️ Impossible de modifier un exercice clôturé qui n\'est pas le premier exercice.',
                        type: 'warning',
                        duration: 5000
                    });
                }
            }
            return;
        }

        // Formater les dates pour les inputs
        const dateDebutFormatted = exercice.dateDebut ? exercice.dateDebut.split('T')[0] : '';
        const dateFinFormatted = exercice.dateFin ? exercice.dateFin.split('T')[0] : '';
        const finPourCodeInit = this.calculerDateFin12MoisFinDeMois(dateDebutFormatted) || dateFinFormatted;
        const codeAfficheInit =
            this.genererCodeDepuisDateFinYYYYMMDD(finPourCodeInit) || exercice.codeExercice || '';

        this._fermerModal('modifierExerciceModal');

        const modalHtml = `
            <div class="modal-overlay" id="modifierExerciceModal" onclick="event.target === this && ${this._legacyCloseOnclick('modifierExerciceModal')}" style="background: rgba(0, 0, 0, 0.6); backdrop-filter: blur(4px); display: flex; align-items: center; justify-content: center; padding: 20px; overflow-y: auto; min-height: 100vh; box-sizing: border-box;${this._usesParentModalMount() ? ' z-index:100300;' : ''}">
                <div class="modal" style="max-width: 700px; width: 100%; border-radius: 24px; overflow: hidden; box-shadow: 0 20px 60px rgba(0, 0, 0, 0.3); max-height: 80vh; display: flex; flex-direction: column; flex-shrink: 0; margin: auto;" onclick="event.stopPropagation()">
                    <!-- En-tête amélioré avec gradient -->
                    <div class="modal-header" style="background: linear-gradient(135deg, #6366f1 0%, #8b5cf6 100%); padding: 28px; color: white; position: relative; overflow: hidden; flex-shrink: 0;">
                        <div style="position: absolute; top: -50px; right: -50px; width: 200px; height: 200px; background: rgba(255, 255, 255, 0.1); border-radius: 50%;"></div>
                        <div style="position: absolute; bottom: -30px; left: -30px; width: 150px; height: 150px; background: rgba(255, 255, 255, 0.1); border-radius: 50%;"></div>
                        <div style="display: flex; justify-content: space-between; align-items: center; position: relative; z-index: 1; flex-wrap: wrap; gap: 16px;">
                            <div style="display: flex; align-items: center; gap: 16px; flex: 1;">
                                <div style="font-size: 48px; filter: drop-shadow(0 4px 8px rgba(0,0,0,0.2));">✏️</div>
                                <div>
                                    <h3 style="margin: 0 0 4px 0; font-size: 24px; font-weight: 700; text-shadow: 0 2px 4px rgba(0,0,0,0.2);">Modifier l'Exercice</h3>
                                    <p style="margin: 0; font-size: 14px; opacity: 0.95;">${exercice.codeExercice}</p>
                                </div>
                            </div>
                            <div style="display: flex; justify-content: flex-end;">
                                <button type="button" class="modal-close" onclick="${this._legacyCloseOnclick('modifierExerciceModal')}" style="display: flex; align-items: center; justify-content: center; gap: 10px; padding: 18px; font-weight: 700; border-radius: 14px; background: rgba(255, 255, 255, 0.2); box-shadow: 0 4px 16px rgba(0, 0, 0, 0.2); transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1); border: 1px solid rgba(255, 255, 255, 0.3); color: white; font-size: 15px; cursor: pointer; backdrop-filter: blur(10px);" onmouseover="this.style.background='rgba(255, 255, 255, 0.3)'; this.style.transform='translateY(-3px) scale(1.02)'; this.style.boxShadow='0 8px 24px rgba(0, 0, 0, 0.3)';" onmouseout="this.style.background='rgba(255, 255, 255, 0.2)'; this.style.transform='translateY(0) scale(1)'; this.style.boxShadow='0 4px 16px rgba(0, 0, 0, 0.2)';" title="Fermer">✕</button>
                            </div>
                        </div>
                    </div>
                    <div class="modal-body" style="padding: 32px; background: linear-gradient(135deg, #ffffff 0%, #f8fafc 100%); overflow-y: auto; overflow-x: hidden; flex: 1; min-height: 0; -webkit-overflow-scrolling: touch;">
                        <!-- Informations de l'exercice améliorées -->
                        <div style="background: linear-gradient(135deg, #ffffff 0%, #f8fafc 100%); padding: 24px; border-radius: 20px; margin-bottom: 32px; border: 2px solid #e5e7eb; box-shadow: 0 8px 30px rgba(0, 0, 0, 0.08); position: relative; overflow: hidden;">
                            <div style="position: absolute; top: 0; left: 0; right: 0; height: 6px; background: linear-gradient(90deg, #6366f1 0%, #8b5cf6 100%);"></div>
                            <div style="display: flex; align-items: center; gap: 16px; margin-bottom: 20px;">
                                <div style="width: 64px; height: 64px; background: linear-gradient(135deg, #6366f1 0%, #8b5cf6 100%); border-radius: 16px; display: flex; align-items: center; justify-content: center; font-size: 32px; box-shadow: 0 8px 16px rgba(99, 102, 241, 0.3);">
                                    📊
                                </div>
                                <div style="flex: 1;">
                                    <h4 style="margin: 0 0 6px 0; font-size: 20px; font-weight: 700; color: var(--text-primary);">${exercice.codeExercice}</h4>
                                    <div style="display: flex; gap: 12px; align-items: center; flex-wrap: wrap;">
                                        ${estCloture ? '<span style="display: inline-flex; align-items: center; gap: 6px; padding: 6px 12px; background: linear-gradient(135deg, #ef4444 0%, #dc2626 100%); color: white; border-radius: 12px; font-size: 12px; font-weight: 700; box-shadow: 0 2px 8px rgba(239, 68, 68, 0.3);"><span>🔒</span><span>Clôturé</span></span>' : '<span style="display: inline-flex; align-items: center; gap: 6px; padding: 6px 12px; background: linear-gradient(135deg, #3b82f6 0%, #2563eb 100%); color: white; border-radius: 12px; font-size: 12px; font-weight: 700; box-shadow: 0 2px 8px rgba(59, 130, 246, 0.3);"><span>🔓</span><span>' + (typeof exercice.getStatutDossierLabel === 'function' ? exercice.getStatutDossierLabel() : 'En cours') + '</span></span>'}
                                        ${societe.exerciceActifId === exerciceId ? '<span style="display: inline-flex; align-items: center; gap: 6px; padding: 6px 12px; background: linear-gradient(135deg, #10b981 0%, #059669 100%); color: white; border-radius: 12px; font-size: 12px; font-weight: 700; box-shadow: 0 2px 8px rgba(16, 185, 129, 0.3);"><span>⭐</span><span>Actif</span></span>' : ''}
                                    </div>
                                </div>
                            </div>
                            <div style="padding-top: 20px; border-top: 2px solid #e5e7eb;">
                                <p style="margin: 0; font-size: 14px; color: var(--text-secondary); display: flex; align-items: center; gap: 8px;">
                                    <span>📅</span>
                                    <span>Période actuelle : ${this.formatDateFr(exercice.dateDebut)} → ${this.formatDateFr(exercice.dateFin)}</span>
                                </p>
                            </div>
                        </div>

                        <!-- Formulaire de modification amélioré -->
                        <div style="background: linear-gradient(135deg, #ffffff 0%, #f8fafc 100%); padding: 28px; border-radius: 20px; margin-bottom: 32px; border: 2px solid #e5e7eb; box-shadow: 0 8px 30px rgba(0, 0, 0, 0.08);">
                            <h4 style="margin: 0 0 24px 0; font-size: 18px; font-weight: 700; color: var(--text-primary); display: flex; align-items: center; gap: 12px;">
                                <span style="font-size: 24px;">📅</span>
                                <span>Modifier les dates</span>
                            </h4>
                            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 20px;">
                                <div class="form-group" style="margin: 0;">
                                    <label for="modifDateDebut" style="font-weight: 700; margin-bottom: 12px; display: block; font-size: 14px; color: var(--text-primary);">
                                        Date de Début <span class="required" style="color: #ef4444;">*</span>
                                    </label>
                                    <input type="date" id="modifDateDebut" class="form-input" value="${dateDebutFormatted}" required
                                           style="padding: 14px 16px; border-radius: 12px; border: 2px solid #e5e7eb; font-size: 15px; transition: all 0.3s ease;"
                                           onfocus="this.style.borderColor='#6366f1'; this.style.boxShadow='0 0 0 3px rgba(99, 102, 241, 0.1)';"
                                           onblur="this.style.borderColor='#e5e7eb'; this.style.boxShadow='none';">
                                </div>

                                <div class="form-group" style="margin: 0;">
                                    <label for="modifDateFin" style="font-weight: 700; margin-bottom: 12px; display: block; font-size: 14px; color: var(--text-primary);">
                                        Date de fin <span style="font-weight: 600; color: #64748b;">(auto)</span>
                                    </label>
                                    <input type="date" id="modifDateFin" class="form-input" value="${dateFinFormatted}" required readonly
                                           title="Calculée automatiquement : 12 mois civils, dernier jour du mois"
                                           style="padding: 14px 16px; border-radius: 12px; border: 2px solid #e5e7eb; font-size: 15px; transition: all 0.3s ease; background: #f1f5f9; cursor: default;"
                                           onfocus="this.style.borderColor='#6366f1'; this.style.boxShadow='0 0 0 3px rgba(99, 102, 241, 0.1)';"
                                           onblur="this.style.borderColor='#e5e7eb'; this.style.boxShadow='none';">
                                    <p style="margin: 8px 0 0; font-size: 12px; color: #64748b; line-height: 1.45;">À partir de la date de début : douze mois, dernier jour du mois (exercice comptable standard).</p>
                                </div>
                            </div>
                            <div class="form-group" style="margin: 20px 0 0 0;">
                                <label for="modifCodeExercice" style="font-weight: 700; margin-bottom: 12px; display: block; font-size: 14px; color: var(--text-primary);">
                                    Code exercice <span style="font-weight: 600; color: #64748b;">(auto)</span>
                                </label>
                                <input type="text" id="modifCodeExercice" readonly class="form-input" value="${String(codeAfficheInit).replace(/"/g, '&quot;')}"
                                       title="EX + année + mois de la date de clôture (date de fin)"
                                       style="padding: 14px 16px; border-radius: 12px; border: 2px solid #e5e7eb; font-size: 15px; background: #f1f5f9; cursor: default; color: var(--text-primary);">
                                <p style="margin: 8px 0 0; font-size: 12px; color: #64748b; line-height: 1.45;">Dérivé de la date de clôture : format EXAAAAmm (ex. EX202506 pour une fin en juin 2025).</p>
                            </div>
                        </div>

                        ${estCloture ? `
                            <div style="background: linear-gradient(135deg, #fffbeb 0%, #fef3c7 100%); padding: 20px; border-radius: 16px; border: 2px solid #f59e0b; margin-bottom: 32px; box-shadow: 0 4px 12px rgba(245, 158, 11, 0.15);">
                                <div style="display: flex; align-items: flex-start; gap: 12px;">
                                    <span style="font-size: 28px; flex-shrink: 0;">⚠️</span>
                                    <div style="flex: 1;">
                                        <strong style="color: #d97706; font-size: 15px; display: block; margin-bottom: 6px;">Exercice clôturé</strong>
                                        <div style="font-size: 13px; color: #92400e; line-height: 1.6;">
                                            La modification de cet exercice peut affecter l'intégrité des données. 
                                            ${estPremier ? 'Modification autorisée car c\'est le premier exercice.' : ''}
                                        </div>
                                    </div>
                                </div>
                            </div>
                        ` : ''}
                    </div>
                    <div class="modal-footer" style="padding: 24px 32px; border-top: 2px solid #e5e7eb; display: flex; justify-content: flex-end; gap: 16px; flex-wrap: wrap; flex-shrink: 0; background: linear-gradient(135deg, #f8fafc 0%, #ffffff 100%);">
                        <button type="button" class="btn btn-secondary" onclick="${this._legacyCloseOnclick('modifierExerciceModal')}" style="padding: 14px 28px; border-radius: 14px; font-weight: 700; font-size: 15px; background: white; border: 2px solid #e5e7eb; color: var(--text-primary); transition: all 0.3s ease;" onmouseover="this.style.borderColor='#94a3b8'; this.style.background='#f1f5f9'; this.style.transform='translateY(-2px)';" onmouseout="this.style.borderColor='#e5e7eb'; this.style.background='white'; this.style.transform='translateY(0)';">✕ Annuler</button>
                        <span class="btn btn-outline" style="display: inline-flex; align-items: center; justify-content: center; gap: 10px; padding: 18px 32px; font-weight: 700; border-radius: 14px; cursor: default;">
                            <span>Auto-save activé</span>
                        </span>
                    </div>
                </div>
            </div>
        `;

        this._getModalMountBody().insertAdjacentHTML('beforeend', modalHtml);

        setTimeout(() => {
            const deb = this._modalGetElementById('modifDateDebut');
            const fin = this._modalGetElementById('modifDateFin');
            if (fin) {
                fin.readOnly = true;
                fin.setAttribute('aria-readonly', 'true');
            }
            this.appliquerModifDateFinAutomatique();
            if (deb) {
                const onDebutChange = () => this.appliquerModifDateFinAutomatique();
                deb.addEventListener('change', onDebutChange);
                deb.addEventListener('input', onDebutChange);
            }
        }, 100);
    }

    /**
     * Générer automatiquement le code de l'exercice (EXAAAAmm) à partir de la date de clôture.
     */
    genererCodeExerciceAutomatique() {
        const dateFinInput = this._modalGetElementById('modifDateFin');
        if (!dateFinInput || !dateFinInput.value) return null;
        return this.genererCodeDepuisDateFinYYYYMMDD(dateFinInput.value);
    }

    /**
     * Enregistrer les modifications de l'exercice
     */
    enregistrerModificationExercice(exerciceId) {
        const societe = this.getCurrentSociete();
        if (!this.currentAdmin || !societe) return;
        const exercice = (societe.exercices || []).find(ex => ex.id === exerciceId);
        if (!exercice) {
            if (typeof alerteManager !== 'undefined') {
                alerteManager.afficherErreur('Erreur : Exercice non trouvé');
            } else {
                if (typeof NotificationManager !== 'undefined' && NotificationManager.createNotification) {
                    NotificationManager.createNotification({
                        message: 'Erreur : Exercice non trouvé',
                        type: 'error',
                        duration: 5000
                    });
                }
            }
            return;
        }

        const elDebut = this._modalGetElementById('modifDateDebut');
        const elFin = this._modalGetElementById('modifDateFin');
        const nouvelleDateDebut = elDebut ? elDebut.value : '';
        const nouvelleDateFin = elFin ? elFin.value : '';

        // Validations
        if (!nouvelleDateDebut || !nouvelleDateFin) {
            if (typeof alerteManager !== 'undefined') {
                alerteManager.afficherErreur('⚠️ Les dates sont obligatoires');
            } else {
                if (typeof NotificationManager !== 'undefined' && NotificationManager.createNotification) {
                    NotificationManager.createNotification({
                        message: '⚠️ Les dates sont obligatoires',
                        type: 'warning',
                        duration: 5000
                    });
                }
            }
            return;
        }

        if (new Date(nouvelleDateDebut) >= new Date(nouvelleDateFin)) {
            if (typeof alerteManager !== 'undefined') {
                alerteManager.afficherErreur('⚠️ La date de début doit être avant la date de fin');
            } else {
                if (typeof NotificationManager !== 'undefined' && NotificationManager.createNotification) {
                    NotificationManager.createNotification({
                        message: '⚠️ La date de début doit être avant la date de fin',
                        type: 'warning',
                        duration: 5000
                    });
                }
            }
            return;
        }

        // Générer automatiquement le code basé sur la date de clôture
        const nouveauCode = this.genererCodeExerciceAutomatique();

        // Confirmation
        const self = this;
        const confirmMsg = `Voulez-vous modifier l'exercice ${exercice.codeExercice} ?\n\nNouveau code : ${nouveauCode}\nNouvelles dates : ${this.formatDateFr(nouvelleDateDebut)} au ${this.formatDateFr(nouvelleDateFin)}`;
        (typeof showModalConfirm === 'function' ? showModalConfirm(confirmMsg, 'Confirmation') : Promise.resolve(confirm(confirmMsg))).then(function(ok) {
        if (!ok) return;

        // Appliquer les modifications
        exercice.codeExercice = nouveauCode;
        exercice.dateDebut = nouvelleDateDebut;
        exercice.dateFin = nouvelleDateFin;

        // Sauvegarder
        // Sauvegarde automatique globale

        // Notification
        self.afficherNotification('✅ Exercice modifié avec succès', 'success');
        self._fermerModal('modifierExerciceModal');
        self._closeActionsExerciceUi();

        // Rafraîchir la vue actuelle pour afficher les modifications
        setTimeout(() => {
            if (typeof exerciceManager !== 'undefined') {
                exerciceManager.rafraichir();
            }
            if (typeof window.refreshCurrentView === 'function') {
                window.refreshCurrentView();
            } else {
                location.reload();
            }
        }, 500);
        });
    }

    /**
     * Action : Clôturer
     */
    actionCloturerExercice(exerciceId) {
        const self = this;
        (typeof showModalConfirm === 'function' ? showModalConfirm('Voulez-vous clôturer cet exercice ? Il ne pourra plus être modifié (mais peut être déclôturé).', 'Confirmation') : Promise.resolve(confirm('Clôturer ?'))).then(function(ok) {
        if (!ok) return;
            // Double validation (si activée) : créer une demande d'approbation au lieu d'exécuter directement
            try {
                const admin = self.currentAdmin || (typeof window.currentAdmin !== 'undefined' ? window.currentAdmin : null);
                const soc = admin?.societe;
                const requireDV = soc?.parametres?.doubleValidationSensitiveOps === true;
                if (requireDV && typeof window.workflowManager !== 'undefined' && window.workflowManager?.createApprovalRequest) {
                    const ex = soc?.exercices?.find(e => e.id === exerciceId);
                    const label = ex?.codeExercice || exerciceId;
                    window.workflowManager.createApprovalRequest(
                        'sensitive_op',
                        exerciceId,
                        { op: 'cloturer_exercice', exerciceId },
                        `Clôture exercice ${label}`
                    );
                    if (typeof self.afficherNotification === 'function') {
                        self.afficherNotification('✅ Demande de clôture envoyée pour validation (Workflow).', 'success');
                    }
                    self._fermerModal('exerciceActionsModal');
                    if (typeof window.showView === 'function') window.showView('workflow');
                    return;
                }
            } catch (_) {}

            const result = self.cloturerExercice(exerciceId);
            
            if (result.success) {
                self.afficherNotification('✅ Exercice clôturé avec succès', 'success');
                self._closeActionsExerciceUi();
                setTimeout(() => {
                    if (typeof window.refreshCurrentView === 'function') {
                        window.refreshCurrentView();
                    } else {
                        location.reload();
                    }
                }, 1000);
            } else {
                alert('Erreur : ' + result.error);
            }
        });
    }

    /**
     * Action : Déclôturer
     */
    actionDecloturerExercice(exerciceId) {
        const msg = 'Voulez-vous déclôturer cet exercice ? Il deviendra à nouveau modifiable.';
        (typeof showModalConfirm === 'function' ? showModalConfirm(msg, 'Confirmation') : Promise.resolve(confirm(msg))).then((ok) => {
        if (!ok) return;
            const result = this.decloturerExercice(exerciceId);
            
            if (result.success) {
                this.afficherNotification('✅ Exercice déclôturé avec succès', 'success');
                this._closeActionsExerciceUi();
                setTimeout(() => {
                    if (typeof window.refreshCurrentView === 'function') {
                        window.refreshCurrentView();
                    } else {
                        location.reload();
                    }
                }, 1000);
            } else {
                alert('Erreur : ' + result.error);
            }
        });
    }

    /**
     * Action : Supprimer l'exercice
     */
    actionSupprimerExercice(exerciceId) {
        const societe = this.getCurrentSociete();
        const exercice = societe?.exercices?.find(ex => ex.id === exerciceId);
        if (!exercice) return;

        const nbExercices = societe.getTousLesExercices().length;
        if (nbExercices <= 1) {
            if (typeof alerteManager !== 'undefined') {
                alerteManager.afficherErreur('Impossible de supprimer le dernier exercice. Il doit rester au moins un exercice comptable.');
            } else {
                alert('Impossible de supprimer le dernier exercice. Il doit rester au moins un exercice comptable.');
            }
            return;
        }

        const msg = `Êtes-vous sûr de vouloir supprimer l'exercice "${exercice.codeExercice}" ?\n\nCette action est IRRÉVERSIBLE. Les données rattachées à cet exercice ne seront plus visibles.`;
        const self = this;
        (typeof showModalConfirm === 'function' ? showModalConfirm(msg, 'Confirmation') : Promise.resolve(confirm(msg))).then(function(ok) {
        if (!ok) return;

        // Double validation (si activée) : créer une demande d'approbation au lieu d'exécuter directement
        try {
            const admin = self.currentAdmin || (typeof window.currentAdmin !== 'undefined' ? window.currentAdmin : null);
            const soc = admin?.societe;
            const requireDV = soc?.parametres?.doubleValidationSensitiveOps === true;
            if (requireDV && typeof window.workflowManager !== 'undefined' && window.workflowManager?.createApprovalRequest) {
                const label = exercice?.codeExercice || exerciceId;
                window.workflowManager.createApprovalRequest(
                    'sensitive_op',
                    exerciceId,
                    { op: 'supprimer_exercice', exerciceId },
                    `Suppression exercice ${label}`
                );
                if (typeof self.afficherNotification === 'function') {
                    self.afficherNotification('✅ Demande de suppression envoyée pour validation (Workflow).', 'success');
                }
                self._closeActionsExerciceUi();
                if (typeof window.showView === 'function') window.showView('workflow');
                return;
            }
        } catch (_) {}

        const result = dataManager.supprimerExercice(self.currentAdmin.id, exerciceId);

        if (result.success) {
            if (typeof alerteManager !== 'undefined') {
                alerteManager.afficherSucces('✅ Exercice supprimé avec succès');
            } else if (typeof self.afficherNotification === 'function') {
                self.afficherNotification('✅ Exercice supprimé avec succès', 'success');
            } else {
                alert('✅ Exercice supprimé avec succès');
            }
            self._closeActionsExerciceUi();
            if (typeof exerciceManager !== 'undefined' && typeof exerciceManager.chargerExercices === 'function') {
                exerciceManager.chargerExercices();
            }
            if (typeof window.refreshCompanyData === 'function') {
                window.refreshCompanyData();
            }
            if (typeof window.refreshCurrentView === 'function') {
                window.refreshCurrentView();
            }
        } else {
            alert('Erreur : ' + (result.error || 'Impossible de supprimer l\'exercice'));
        }
        });
    }

    /**
     * Action : Créer suivant
     */
    actionCreerExerciceSuivant(exerciceId) {
        const result = this.creerExerciceSuivant(exerciceId);
        
        if (!result.success && !result.needsConfirmation && !result.completionModalShown) {
            if (typeof alerteManager !== 'undefined' && alerteManager.afficherErreur) {
                alerteManager.afficherErreur(result.error || 'Impossible de créer l\'exercice suivant.');
            } else {
                alert(result.error || 'Erreur : impossible de créer l\'exercice suivant.');
            }
        }
        // Le modal de confirmation s'affiche automatiquement
    }

    /**
     * Action : Créer l'exercice précédent (réservé au cas un seul exercice) — flux modale unique.
     */
    actionCreerExercicePrecedent(exerciceId) {
        const result = this.creerExercicePrecedent(exerciceId);
        if (!result.success && !result.needsConfirmation && !result.completionModalShown) {
            if (typeof alerteManager !== 'undefined' && alerteManager.afficherErreur) {
                alerteManager.afficherErreur(result.error || 'Impossible de préparer l\'exercice précédent.');
            } else {
                alert(result.error || 'Erreur : impossible de préparer l\'exercice précédent.');
            }
        }
    }

    /**
     * Action : Définir comme actif
     */
    actionDefinirActif(exerciceId) {
        this.syncCurrentAdmin();
        if (!this.currentAdmin) return;
        const result = dataManager.changerExerciceActif(this.currentAdmin.id, exerciceId);
        
        if (result.success) {
            this.afficherNotification('✅ Exercice actif changé', 'success');
            this._closeActionsExerciceUi();
            setTimeout(() => {
                if (typeof window.refreshCurrentView === 'function') {
                    window.refreshCurrentView();
                } else {
                    location.reload();
                }
            }, 1000);
        } else {
            alert('Erreur : ' + result.error);
        }
    }

    /**
     * Rendre tous les exercices cliquables (ouvre le menu Actions sur l'Exercice)
     */
    rendreExercicesCliquables() {
        document.querySelectorAll('.exercice-item').forEach(item => {
            item.style.cursor = 'pointer';
            item.title = 'Cliquez pour les actions';
            const exerciceId = item.dataset.exerciceId;
            if (exerciceId) {
                item.addEventListener('click', (e) => {
                    this.afficherMenuExercice(exerciceId, e);
                });
            }
        });
        document.querySelectorAll('[data-exercice-card]').forEach(card => {
            card.style.cursor = 'pointer';
            const exerciceId = card.dataset.exerciceCard;
            if (exerciceId) {
                card.addEventListener('click', (e) => {
                    if (!e.target.closest('select') && !e.target.closest('button')) {
                        this.afficherMenuExercice(exerciceId, e);
                    }
                });
            }
        });
    }

    /**
     * Afficher notification
     */
    afficherNotification(message, type = 'info') {
        const notification = document.createElement('div');
        notification.className = `notification notification-${type}`;
        notification.style.cssText = `
            position: fixed;
            top: 20px;
            right: 20px;
            padding: 16px 24px;
            background: ${type === 'success' ? '#10b981' : '#ef4444'};
            color: white;
            border-radius: 8px;
            box-shadow: 0 10px 40px rgba(0,0,0,0.2);
            z-index: 10000;
            animation: slideInRight 0.3s ease-out;
            font-weight: 600;
        `;
        notification.textContent = message;
        
        document.body.appendChild(notification);
        
        setTimeout(() => {
            notification.style.animation = 'slideOutRight 0.3s ease-out';
            setTimeout(() => notification.remove(), 300);
        }, 3000);
    }

    /**
     * Moyenne des rubriques Juridique / Fiscal (+ Social si gestion salariés = Oui).
     * Même principe que dashboardAnalytics.calculateCompletionRate et le hub React.
     */
    calculerTauxCompletion(exercice) {
        if (!exercice) return 0;

        const jur =
            exercice.juridique && typeof calculerCompletudeJuridiqueTotale === 'function'
                ? Number(calculerCompletudeJuridiqueTotale(exercice.juridique)) || 0
                : 0;

        const fis =
            exercice.fiscal && typeof calculerCompletudeFiscal === 'function'
                ? Number(calculerCompletudeFiscal(exercice.fiscal)) || 0
                : 0;

        const vueSocialActive = !!(exercice.juridique && exercice.juridique.gestionSalaries === 'Oui');

        const rubrics = [jur, fis];
        if (vueSocialActive && typeof calculerCompletudeSocial === 'function') {
            const socBloc = exercice.social && typeof exercice.social === 'object' ? exercice.social : {};
            rubrics.push(Number(calculerCompletudeSocial(socBloc)) || 0);
        }

        if (!rubrics.length) return 0;
        const avg = rubrics.reduce((a, b) => a + b, 0) / rubrics.length;
        return Math.max(0, Math.min(100, avg));
    }

    /**
     * HTML du panneau « L'exercice n'est pas complet » (vue dédiée).
     * @param {number} tauxCompletion - pourcentage affiché
     * @param {'suivant'|'precedent'} type
     * @returns {string}
     */
    buildCompletionIncompletePanelHTML(tauxCompletion, type) {
        const isSuivant = type === 'suivant';
        const typeLabel = isSuivant ? 'suivant' : 'précédent';
        const typeLabelTitle = isSuivant ? 'Suivant' : 'Précédent';
        const typeIcon = isSuivant ? '➡️' : '⬅️';
        const tauxArrondi = Math.min(100, Math.max(0, Math.round(Number(tauxCompletion) || 0)));
        const ref = this._eamRef();
        const barColor1 = tauxArrondi === 100 ? '#10b981' : '#ef4444';
        const barColor2 = tauxArrondi === 100 ? '#059669' : '#dc2626';
        const pctColor = tauxArrondi === 100 ? '#10b981' : '#ef4444';
        const reste = 100 - tauxArrondi;
        const resteS = reste > 1 ? 's' : '';
        return `
            <div class="finaxis-completion-incomplete-vue-panel" style="width:100%;max-width:none;margin:0;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0;box-shadow:0 10px 40px rgba(0,0,0,0.08);background:#fff;display:flex;flex-direction:column;min-height:0;flex:1;">
                <div style="background:linear-gradient(135deg,#ef4444 0%,#f59e0b 100%);padding:28px;color:#fff;position:relative;overflow:hidden;flex-shrink:0;">
                    <div style="position:absolute;top:-50px;right:-50px;width:200px;height:200px;background:rgba(255,255,255,0.1);border-radius:50%;"></div>
                    <div style="position:absolute;bottom:-30px;left:-30px;width:150px;height:150px;background:rgba(255,255,255,0.1);border-radius:50%;"></div>
                    <div style="display:flex;justify-content:space-between;align-items:flex-start;position:relative;z-index:1;flex-wrap:wrap;gap:16px;">
                        <div style="display:flex;align-items:flex-start;gap:16px;flex:1;min-width:0;">
                            <div style="font-size:48px;filter:drop-shadow(0 4px 8px rgba(0,0,0,0.2));flex-shrink:0;">⚠️</div>
                            <div style="min-width:0;">
                                <div style="display:inline-flex;align-items:center;gap:8px;padding:8px 14px;margin-bottom:10px;background:rgba(255,255,255,0.2);border-radius:9999px;font-size:13px;font-weight:700;letter-spacing:0.02em;">${typeIcon} Tentative : exercice ${typeLabel}</div>
                                <h2 style="margin:0 0 6px 0;font-size:24px;font-weight:700;text-shadow:0 2px 4px rgba(0,0,0,0.2);">L'exercice n'est pas complet</h2>
                                <p style="margin:0;font-size:14px;opacity:0.95;line-height:1.5;">Impossible de créer l'exercice <strong>${typeLabelTitle}</strong> tant que l'exercice actuel n'est pas complété à 100&nbsp;%.</p>
                            </div>
                        </div>
                        <button type="button" class="civ-header-close modal-close" onclick="${ref}.fermerVueCompletionIncomplete()" title="Fermer" aria-label="Fermer">✕</button>
                    </div>
                </div>
                <div class="finaxis-civp-scroll" style="padding:32px;background:linear-gradient(135deg,#ffffff 0%,#f8fafc 100%);flex:1;overflow-y:auto;min-height:0;-webkit-overflow-scrolling:touch;">
                    <div style="background:linear-gradient(135deg,#fef2f2 0%,#fee2e2 100%);padding:24px;border-radius:16px;border:2px solid #ef4444;margin-bottom:24px;box-shadow:0 4px 12px rgba(239,68,68,0.15);">
                        <div style="display:flex;align-items:flex-start;gap:16px;">
                            <div style="width:48px;height:48px;background:linear-gradient(135deg,#ef4444 0%,#dc2626 100%);border-radius:12px;display:flex;align-items:center;justify-content:center;font-size:28px;flex-shrink:0;">🚫</div>
                            <div style="flex:1;">
                                <h4 style="margin:0 0 8px 0;font-size:18px;font-weight:700;color:#dc2626;">Complétion requise : 100&nbsp;%</h4>
                                <p style="margin:0;font-size:14px;color:#991b1b;line-height:1.6;">
                                    Même règle pour l’<strong>exercice suivant</strong> et l’<strong>exercice précédent</strong> : l’exercice actuel doit être complété à 100&nbsp;%.<br>
                                    Votre demande concernait l’<strong>exercice ${typeLabel}</strong> — progression actuelle : <strong style="color:#dc2626;font-size:16px;">${tauxArrondi}&nbsp;%</strong>.
                                </p>
                            </div>
                        </div>
                    </div>
                    <div style="background:linear-gradient(135deg,#ffffff 0%,#f8fafc 100%);padding:24px;border-radius:16px;border:2px solid #e5e7eb;margin-bottom:24px;">
                        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
                            <span style="font-size:14px;font-weight:700;color:var(--text-primary);">Progression actuelle</span>
                            <span style="font-size:16px;font-weight:700;color:${pctColor};">${tauxArrondi}&nbsp;%</span>
                        </div>
                        <div style="width:100%;height:24px;background:#e5e7eb;border-radius:12px;overflow:hidden;">
                            <div style="width:${tauxArrondi}%;height:100%;background:linear-gradient(90deg,${barColor1} 0%,${barColor2} 100%);border-radius:12px;transition:width 0.3s ease;"></div>
                        </div>
                        <p style="margin:12px 0 0 0;font-size:12px;color:var(--text-secondary);text-align:center;">
                            ${reste}&nbsp;% restant${resteS} à compléter
                        </p>
                    </div>
                    <div style="background:linear-gradient(135deg,#fffbeb 0%,#fef3c7 100%);padding:20px;border-radius:16px;border:2px solid #f59e0b;box-shadow:0 4px 12px rgba(245,158,11,0.15);">
                        <div style="display:flex;align-items:flex-start;gap:12px;">
                            <span style="font-size:24px;flex-shrink:0;">💡</span>
                            <div style="flex:1;">
                                <strong style="color:#d97706;font-size:14px;display:block;margin-bottom:6px;">Que faire ?</strong>
                                <p style="margin:0;font-size:13px;color:#92400e;line-height:1.6;">
                                    Complétez tous les champs obligatoires de l'exercice actuel (exercice suivant comme exercice précédent).<br>
                                    Ouvrez les modules ou les sections Juridique, Social et Fiscal.
                                </p>
                            </div>
                        </div>
                    </div>
                </div>
                <div style="padding:24px 32px;border-top:2px solid #e5e7eb;display:flex;justify-content:flex-end;gap:16px;flex-wrap:wrap;background:linear-gradient(135deg,#f8fafc 0%,#ffffff 100%);flex-shrink:0;">
                    <button type="button" class="civ-btn civ-btn--muted btn btn-secondary" onclick="${ref}.fermerVueCompletionIncomplete()">Fermer</button>
                    <button type="button" class="civ-btn civ-btn--primary-soft btn btn-primary" onclick="${this._completionGoModulesOnclick()}">Compléter les données</button>
                </div>
            </div>`;
    }

    /**
     * Ferme la vue complétion et revient à la vue mémorisée (exercices, actions, exercice précédent).
     */
    fermerVueCompletionIncomplete() {
        let v = 'exercices';
        try {
            const s = sessionStorage.getItem('finaxis_completion_incomplete_return_view');
            if (s && /^[a-zA-Z][a-zA-Z0-9_]*$/.test(String(s).trim())) v = String(s).trim();
        } catch (_) {}
        try {
            sessionStorage.removeItem('finaxis_completion_incomplete_taux');
            sessionStorage.removeItem('finaxis_completion_incomplete_type');
            sessionStorage.removeItem('finaxis_completion_incomplete_return_view');
        } catch (_) {}
        if (typeof showView === 'function') showView(v);
    }

    /**
     * Ouvre la vue « L'exercice n'est pas complet » (remplace l'ancienne modale).
     * @param {number} tauxCompletion
     * @param {'suivant'|'precedent'} type
     * @param {string} [returnViewOverride] - vue de retour après fermeture (ex. 'exerciceActions')
     */
    afficherMessageCompletionIncomplete(tauxCompletion, type, returnViewOverride) {
        this._fermerModal('completionIncompleteModal');
        const taux = Math.min(100, Math.max(0, Math.round(Number(tauxCompletion) || 0)));
        const typ = type === 'suivant' ? 'suivant' : 'precedent';
        let rv = returnViewOverride;
        if (!rv) {
            rv = 'exercices';
            try {
                if (typeof getVisibleDashboardViewName === 'function') {
                    const vn = getVisibleDashboardViewName();
                    if (vn === 'exerciceActions') rv = vn;
                }
            } catch (_) {}
        }
        try {
            sessionStorage.setItem('finaxis_completion_incomplete_taux', String(taux));
            sessionStorage.setItem('finaxis_completion_incomplete_type', typ);
            sessionStorage.setItem('finaxis_completion_incomplete_return_view', String(rv));
        } catch (_) {}

        /* Déjà sur la vue : rafraîchir le corps uniquement (évite double changement de vue / verrous page-stability). */
        try {
            if (typeof getVisibleDashboardViewName === 'function' && getVisibleDashboardViewName() === 'exerciceCompletionIncomplete') {
                if (typeof window.initExerciceCompletionIncompleteView === 'function') {
                    window.initExerciceCompletionIncompleteView();
                    return;
                }
            }
        } catch (_) {}

        if (typeof showView === 'function') showView('exerciceCompletionIncomplete');
    }
}

// ============================================
// INSTANCE GLOBALE
// ============================================

/**
 * Après fermeture de la confirmation de création (Annuler / fond), rouvrir le dialogue Actions si préservé.
 */
function finaxisTryResumeExerciceActionsAfterConfirmClose() {
    try {
        const dlg = window.__finaxisResumeExerciceActionsDialog;
        window.__finaxisResumeExerciceActionsDialog = null;
        if (dlg && dlg.tagName === 'DIALOG' && dlg.isConnected && typeof dlg.showModal === 'function') {
            dlg.showModal();
            return;
        }
    } catch (_) {}
    try {
        if (window.__finaxisResumeExerciceActionsView && typeof showView === 'function') {
            window.__finaxisResumeExerciceActionsView = false;
            showView('exerciceActions');
        }
    } catch (_) {}
}
window.finaxisTryResumeExerciceActionsAfterConfirmClose = finaxisTryResumeExerciceActionsAfterConfirmClose;

const exerciceActionsManager = new ExerciceActionsManager();
window.exerciceActionsManager = exerciceActionsManager;

console.log('✅ Exercice Actions Manager chargé');

