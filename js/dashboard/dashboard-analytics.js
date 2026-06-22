/**
 * ============================================
 * 📊 DASHBOARD ANALYTICS - VERSION 2.0.0
 * Tableaux de bord interactifs avec graphiques et KPI
 * ============================================
 */

/** Même liste que calculerCompletudeSocial (dashboard.js) — pour détails filled/total */
const SOCIAL_COMPLETION_FIELD_KEYS = [
    'numeroURSSAF', 'numeroSIRET', 'codeNAF', 'libelleNAF',
    'conventionCollective', 'codeIDCC', 'dateApplicationConvention',
    'nombreSalaries', 'nombreCDI', 'nombreCDD', 'nombreTempsPlein',
    'nombreTempsPartiel', 'nombreApprentis', 'nombreStagiaires', 'effectifMoyen',
    'masseSalarialeAnnuelle', 'salaireMoyenBrut', 'chargesSociales', 'tauxCharges',
    'caisseRetraite', 'numeroCaisseRetraite', 'caissePrevoyance', 'numeroPrevoyance',
    'mutuelleSante', 'numeroMutuelle', 'medecineduTravail', 'numeroMedecineTravail',
    'comiteEntreprise', 'deleguesSyndicaux', 'comiteSocieteEconomique', 'nombreRepresentants',
    'budgetFormation', 'nombreHeuresFormation', 'OPCO', 'numeroOPCO',
    'documentUniqueEvaluation', 'dateDerniereDUER', 'tauxAccidentTravail',
    'nombreAccidentsTravail', 'numeroRisqueProfessionnel',
    'contratsAides', 'typeContratsAides', 'aidesEmploi', 'creditImpotApprentissage',
    'dureeTravailHebdo', 'heuresSupplementaires', 'joursFeries',
    'joursCongesPayes', 'joursRTT',
    'inspectionTravail', 'adresseInspection', 'dateDernierControle', 'observationsControle',
    'totalCotisationsPatronales', 'totalCotisationsSalariales',
    'dateDeclarationDSN', 'periodiciteDeclaration',
    'commentairesSocial', 'observationsSocial', 'particularites'
];

const JURIDIQUE_COMPLETION_FIELD_KEYS = [
    'raisonSociale', 'formeJuridique', 'capitalSocial', 'siret', 'adresse', 'codePostal', 'ville',
    'dateCreation', 'numeroRCS', 'objetSocial', 'dureeSociete', 'dateCloture'
];

const FISCAL_COMPLETION_FIELD_KEYS = [
    'regimeFiscal', 'typeImpot', 'categorieRevenu', 'regimeTVA', 'numeroTVA', 'jourDepotTVA',
    'centreImpots', 'commentaireFiscal', 'observationsFiscal'
];

class DashboardAnalytics {
    constructor() {
        this.version = '2.0.0';
        this.charts = {};
        this.chartLoadCheckIntervalId = null;
        this.chartLoadTimeoutId = null;
        this.init();
        console.log('✅ DashboardAnalytics initialisé');
    }

    escapeHtml(s) {
        if (s === null || s === undefined) return '';
        return String(s)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    /**
     * Initialisation
     */
    init() {
        // Charger Chart.js si nécessaire
        this.loadChartJS().then(() => {
            if (typeof Chart === 'undefined') {
                console.warn('⚠️ Chart.js non disponible - Les graphiques seront désactivés');
            }
        }).catch(error => {
            // Gérer l'erreur de manière silencieuse pour ne pas bloquer l'application
            console.warn('⚠️ Chart.js non disponible - Les graphiques seront désactivés');
        });
    }

    /**
     * Charger Chart.js depuis CDN
     */
    loadChartJS() {
        if (typeof Chart !== 'undefined') {
            return Promise.resolve();
        }

        return new Promise((resolve, reject) => {
            // Vérifier si le script existe déjà
            const existingScript = document.querySelector('script[src*="chart.js"]');
            if (existingScript) {
                // Attendre que le script existant se charge
                if (typeof Chart !== 'undefined') {
                    resolve();
                    return;
                }
                if (this.chartLoadCheckIntervalId) clearInterval(this.chartLoadCheckIntervalId);
                if (this.chartLoadTimeoutId) clearTimeout(this.chartLoadTimeoutId);
                // Si le script existe mais Chart n'est pas encore disponible, attendre
                this.chartLoadCheckIntervalId = setInterval(() => {
                    if (typeof Chart !== 'undefined') {
                        clearInterval(this.chartLoadCheckIntervalId);
                        this.chartLoadCheckIntervalId = null;
                        if (this.chartLoadTimeoutId) {
                            clearTimeout(this.chartLoadTimeoutId);
                            this.chartLoadTimeoutId = null;
                        }
                        resolve();
                    }
                }, 100);
                this.chartLoadTimeoutId = setTimeout(() => {
                    if (this.chartLoadCheckIntervalId) {
                        clearInterval(this.chartLoadCheckIntervalId);
                        this.chartLoadCheckIntervalId = null;
                    }
                    this.chartLoadTimeoutId = null;
                    if (typeof Chart === 'undefined') {
                        console.warn('⚠️ Chart.js non disponible après attente, graphiques désactivés');
                        resolve(); // Résoudre quand même pour ne pas bloquer l'application
                    }
                }, 5000);
                return;
            }

            const script = document.createElement('script');
            script.src = 'https://cdn.jsdelivr.net/npm/chart.js@4.4.0/dist/chart.umd.min.js';
            script.async = true;
            script.crossOrigin = 'anonymous';

            script.onload = () => {
                // Vérifier que Chart est bien disponible
                if (typeof Chart !== 'undefined') {
                    console.log('✅ Chart.js chargé');
                    resolve();
                } else {
                    console.warn('⚠️ Chart.js script chargé mais objet Chart non disponible');
                    resolve(); // Résoudre quand même pour ne pas bloquer
                }
            };

            script.onerror = () => {
                console.warn('⚠️ Chart.js non disponible, graphiques désactivés');
                // Résoudre au lieu de rejeter pour éviter les erreurs non capturées
                resolve();
            };

            document.head.appendChild(script);
        }).catch((error) => {
            // Capturer toute erreur et résoudre quand même
            console.warn('⚠️ Erreur lors du chargement de Chart.js:', error.message);
            return Promise.resolve();
        });
    }

    /**
     * Obtenir les données de l'utilisateur actuel
     */
    getCurrentData() {
        // Toujours privilégier l'admin frais depuis dataManager (évite les états obsolètes de currentAdmin).
        const admin = (typeof dataManager !== 'undefined' && typeof dataManager.getCurrentAdministrateur === 'function')
            ? dataManager.getCurrentAdministrateur()
            : (typeof currentAdmin !== 'undefined' ? currentAdmin : null);

        if (!admin) {
            console.warn('⚠️ DashboardAnalytics: Aucun administrateur trouvé');
            return null;
        }

        try {
            if (typeof applySessionSocieteToAdmin === 'function') applySessionSocieteToAdmin(admin);
        } catch (_) {}

        // Aligné sur getSocieteCouranteDisplayNameForHeader : code session / societeCouranteCodeInterne d'abord (insensible à la casse),
        // sinon getter seulement s'il correspond au code (évite objet société obsolète après changement HUB).
        let societeCourante = null;
        try {
            const codeCourant = admin.societeCouranteCodeInterne != null
                ? String(admin.societeCouranteCodeInterne).trim()
                : '';
            const codeNorm = codeCourant.toLowerCase();
            const societes = (typeof admin.getSocietes === 'function')
                ? admin.getSocietes()
                : (Array.isArray(admin.societes) ? admin.societes : []);
            if (codeNorm && Array.isArray(societes)) {
                societeCourante = societes.find((s) => s && String(s.codeInterne || '').trim().toLowerCase() === codeNorm) || null;
            }
            if (!societeCourante) {
                if (typeof admin.getSocieteCourante === 'function') {
                    const g = admin.getSocieteCourante();
                    if (g && (!codeNorm || String(g.codeInterne || '').trim().toLowerCase() === codeNorm)) {
                        societeCourante = g;
                    }
                } else {
                    societeCourante = admin.societe || null;
                    if (societeCourante && codeNorm) {
                        const sc = String(societeCourante.codeInterne || '').trim().toLowerCase();
                        if (sc !== codeNorm) societeCourante = null;
                    }
                }
            }
        } catch (_) {
            societeCourante = null;
        }

        // Vérifier que la société existe ET qu'elle a les informations de base valides
        if (!societeCourante) {
            console.warn('⚠️ DashboardAnalytics: Aucune société associée');
            return null;
        }

        // Ne pas bloquer le tableau de bord si la fiche juridique est encore incomplète (HUB / brouillon) :
        // l’UI affiche des libellés par défaut et les KPI se basent sur l’exercice actif lorsqu’il existe.

        return {
            admin: admin,
            societe: societeCourante,
            exercices: societeCourante.exercices || [],
            exerciceActif: typeof societeCourante.getExerciceActif === 'function' ? societeCourante.getExerciceActif() : null
        };
    }

    /**
     * Calculer les KPI
     */
    calculateKPIs() {
        const data = this.getCurrentData();
        if (!data) return null;

        const exerciceActif = data.exerciceActif;
        const exercices = data.exercices;
        const societeRaisonSociale = data.societe && data.societe.raisonSociale ? String(data.societe.raisonSociale).trim() : 'Société';

        // Taux de complétion global
        const completionRate = this.calculateCompletionRate(exerciceActif);

        // Nombre d'exercices
        const totalExercices = exercices.length;
        const exercicesActifs = exercices.filter(e => e.estActif).length;
        const exercicesClotures = exercices.filter(e => e.estCloture).length;
        const exercicesOuverts = exercices.filter(e => !e.estCloture).length;

        // Anomalies (diagnostic utilise type: 'critique')
        let anomaliesCount = 0;
        // Ex: ["2024 (3)", "2023 (1)"]
        let exercicesAnomaliesTop = [];
        let exercicesAnomaliesTotal = 0;
        let anomaliesPreview = [];
        let totalUtilisateurs = 0;
        let totalUtilisateursEnAttente = 0;
        let allAnomaliesForList = [];
        if (typeof diagnosticExercices !== 'undefined') {
            try {
                const diagnostic = diagnosticExercices.lancerDiagnostic();
                if (diagnostic && Array.isArray(diagnostic.anomalies)) {
                    allAnomaliesForList = diagnostic.anomalies;
                    anomaliesCount = diagnostic.anomalies.filter(a => a.type === 'critique').length;
                } else if (Array.isArray(diagnostic)) {
                    allAnomaliesForList = diagnostic;
                    anomaliesCount = diagnostic.filter(a => a.type === 'critique').length;
                }
                if (diagnostic && diagnostic.stats) {
                    totalUtilisateurs = diagnostic.stats.totalUtilisateurs || 0;
                    totalUtilisateursEnAttente = diagnostic.stats.totalUtilisateursEnAttente || 0;
                }
            } catch (error) {
                console.warn('⚠️ Erreur lors du diagnostic:', error);
            }
        }

        // Apercu des anomalies critiques (affiché dans le KPI sans cliquer)
        try {
            if (Array.isArray(allAnomaliesForList) && allAnomaliesForList.length > 0) {
                const critiques = allAnomaliesForList.filter(a => a && a.type === 'critique');
                anomaliesPreview = critiques.slice(0, 5).map(a => {
                    const code = (a.code || '').toString().trim();
                    const message = (a.message || '').toString().trim();
                    const exerciceLabel = (a.exerciceLabel || a.exerciceCode || a.exerciceId || '').toString().trim();
                    // Tronquer le message pour rester lisible dans la carte
                    const msgShort = message.length > 90 ? message.slice(0, 87) + '...' : message;
                    return { societeRaisonSociale, exerciceLabel: exerciceLabel || 'N/A', code: code || 'N/A', message: msgShort };
                });
            }
        } catch (_) {}

        // Dédouper les anomalies par exercice pour afficher "pour quel exercice"
        try {
            if (Array.isArray(allAnomaliesForList) && allAnomaliesForList.length > 0) {
                const byExercice = {};
                allAnomaliesForList.forEach(a => {
                    if (!a) return;
                    // Préférer le libellé humain de l'exercice (fourni par le diagnostic) à l'ID interne.
                    const rawCode = (a.exerciceLabel || a.exerciceCode || a.exerciceId || '').toString().trim();
                    if (!rawCode) return;
                    byExercice[rawCode] = (byExercice[rawCode] || 0) + 1;
                });

                const entries = Object.entries(byExercice)
                    .sort((a, b) => b[1] - a[1]);
                exercicesAnomaliesTotal = entries.length;
                exercicesAnomaliesTop = entries.slice(0, 3).map(([code, count]) => `${code} (${count})`);
            }
        } catch (_) {}

        // Utilisateurs Ma Société (fallback si diagnostic non chargé)
        if (totalUtilisateurs === 0 && typeof getUtilisateursMaSociete === 'function') {
            try {
                const users = getUtilisateursMaSociete();
                totalUtilisateurs = users ? users.length : 0;
            } catch (e) {
                // ignore
            }
        }
        if (totalUtilisateursEnAttente === 0 && typeof getUtilisateursEnAttenteIdentifiants === 'function') {
            try {
                const enAttente = getUtilisateursEnAttenteIdentifiants();
                totalUtilisateursEnAttente = enAttente ? enAttente.length : 0;
            } catch (e) {
                // ignore
            }
        }

        // Dernière mise à jour
        const lastUpdate = exerciceActif ?
            new Date(exerciceActif.dateCreation).toLocaleDateString('fr-FR') :
            'N/A';

        return {
            completionRate: Math.round(completionRate),
            totalExercices: totalExercices,
            exercicesActifs: exercicesActifs,
            exercicesClotures: exercicesClotures,
            exercicesOuverts: exercicesOuverts,
            anomaliesCount: anomaliesCount,
            exercicesAnomaliesTop: exercicesAnomaliesTop,
            exercicesAnomaliesTotal: exercicesAnomaliesTotal,
            anomaliesPreview: anomaliesPreview,
            totalUtilisateurs: totalUtilisateurs,
            totalUtilisateursEnAttente: totalUtilisateursEnAttente,
            lastUpdate: lastUpdate
        };
    }

    /**
     * Taux global = moyenne des % par rubrique (Juridique, Fiscal, et Social uniquement si gestion salariés = Oui).
     * Aligné sur le hub React / barre de complétion — pas une pondération plate par nombre de champs.
     */
    calculateCompletionRate(exercice) {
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

    calculateSectionCompletion(exercice) {
        if (!exercice) return { juridique: 0, social: null, fiscal: 0, detail: {} };

        const rempli = (typeof isChampRempli === 'function')
            ? isChampRempli
            : function(v) {
                if (v === undefined || v === null) return false;
                if (typeof v === 'number') return true;
                if (typeof v === 'boolean') return true;
                if (typeof v === 'string') return v.trim() !== '';
                return false;
            };

        const detailFilled = (obj, keys) => {
            if (!obj) return { filled: 0, total: keys.length };
            const filled = keys.reduce((n, k) => n + (rempli(obj[k]) ? 1 : 0), 0);
            return { filled, total: keys.length };
        };

        let juridique = 0;
        const jurDetail = exercice.juridique
            ? detailFilled(exercice.juridique, JURIDIQUE_COMPLETION_FIELD_KEYS)
            : { filled: 0, total: JURIDIQUE_COMPLETION_FIELD_KEYS.length };
        if (exercice.juridique && typeof calculerCompletudeJuridiqueTotale === 'function') {
            juridique = calculerCompletudeJuridiqueTotale(exercice.juridique);
        }

        let fiscal = 0;
        const fisDetail = exercice.fiscal
            ? detailFilled(exercice.fiscal, FISCAL_COMPLETION_FIELD_KEYS)
            : { filled: 0, total: FISCAL_COMPLETION_FIELD_KEYS.length };
        if (exercice.fiscal && typeof calculerCompletudeFiscal === 'function') {
            fiscal = calculerCompletudeFiscal(exercice.fiscal);
        }

        const socActive = !!(exercice.juridique && exercice.juridique.gestionSalaries === 'Oui');
        let social = null;
        let socDetail = null;
        if (socActive) {
            const socObj = exercice.social || {};
            socDetail = detailFilled(socObj, SOCIAL_COMPLETION_FIELD_KEYS);
            social = (typeof calculerCompletudeSocial === 'function')
                ? calculerCompletudeSocial(socObj)
                : (socDetail.total > 0 ? Math.round((socDetail.filled / socDetail.total) * 100) : 0);
        }

        return {
            juridique,
            fiscal,
            social,
            detail: {
                jur: jurDetail,
                fis: fisDetail,
                soc: socDetail,
            }
        };
    }

    /**
     * Générer les données pour le graphique des exercices
     */
    getExercicesChartData() {
        const data = this.getCurrentData();
        if (!data) return null;

        const exercices = data.exercices;
        const labels = exercices.map(e => e.codeExercice || 'N/A');
        const dates = exercices.map(e => {
            if (e.dateDebut && e.dateFin) {
                const debut = new Date(e.dateDebut);
                const fin = new Date(e.dateFin);
                const mois = Math.round((fin - debut) / (1000 * 60 * 60 * 24 * 30));
                return mois;
            }
            return 0;
        });

        return {
            labels: labels,
            data: dates,
            colors: exercices.map(e => e.estCloture ? '#ef4444' : '#10b981')
        };
    }

    /**
     * Générer les données pour le graphique de complétion
     */
    getCompletionChartData() {
        const data = this.getCurrentData();
        if (!data) return null;

        const exercices = data.exercices;
        const labels = exercices.map(e => e.codeExercice || 'N/A');
        const completionRates = exercices.map(e => this.calculateCompletionRate(e));

        return {
            labels: labels,
            data: completionRates
        };
    }

    /**
     * Afficher la vue tableau de bord
     */
    showDashboardView() {
        const container = document.getElementById('dashboardAnalyticsView');
        if (!container) return;
        const contentTarget = container.querySelector('.view-content') || container;

        if (!contentTarget.innerHTML || contentTarget.innerHTML.includes('Chargement')) {
            contentTarget.innerHTML = `<div style="display:flex;align-items:center;justify-content:center;padding:60px 20px;gap:12px;">
                <div style="width:22px;height:22px;border:3px solid rgba(99,102,241,.2);border-top-color:#6366f1;border-radius:50%;animation:spin .7s linear infinite;"></div>
                <span style="color:var(--text-secondary);font-size:14px;">Chargement du tableau de bord…</span>
            </div>`;
        }

        setTimeout(() => {
            const data = this.getCurrentData();
            if (!data) {
                const visuelHTML = typeof genererVisuelSocieteManquante !== 'undefined'
                    ? genererVisuelSocieteManquante('Aucune société','Créez une société pour accéder au tableau de bord analytique.','Créer une société',"showView('maSocieteModules')")
                    : `<div style="text-align:center;padding:60px 20px;">
                        <div style="font-size:64px;margin-bottom:16px;">🏢</div>
                        <h3 style="margin:0 0 8px;">Aucune société configurée</h3>
                        <p style="color:var(--text-secondary);margin:0 0 24px;">Créez une société pour voir les statistiques.</p>
                        <button class="btn btn-primary" onclick="showView('maSocieteModules')">➕ Créer une société</button>
                      </div>`;
                contentTarget.innerHTML = `<div class="card"><div class="card-body">${visuelHTML}</div></div>`;
                if (typeof refreshDashboardAnalyticsHeroTitle === 'function') refreshDashboardAnalyticsHeroTitle();
                return;
            }

            const kpis = this.calculateKPIs();
            if (!kpis) {
                contentTarget.innerHTML = `<div class="card"><div class="card-body" style="text-align:center;padding:40px;">
                    <p style="color:var(--text-secondary);">Impossible de calculer les indicateurs.</p>
                </div></div>`;
                return;
            }

            this.destroyCharts();

            const html = `
                <section class="da-layout da-layout-main">
                    ${this.generateSocieteHeader(data, kpis)}
                    ${this.generateDashboardIntro(kpis)}
                    ${this.generateTopRow(data, kpis)}
                    ${this.generateCompletionBreakdown(data, kpis)}
                    ${this.generateAlertsSection(kpis)}
                    ${this.generateChartsSectionCollapsible()}
                    ${this.generateInfoSectionCollapsible(data, kpis)}
                </section>
            `;

            contentTarget.innerHTML = html;

            if (typeof refreshDashboardAnalyticsHeroTitle === 'function') refreshDashboardAnalyticsHeroTitle();
            if (typeof window !== 'undefined') window.exportDashboardData = () => this.exportDashboardData();
            this._wireDashboardEvents(contentTarget);

            const d2 = this.getCurrentData();
            if (d2) {
                const ouv = document.getElementById('exercicesOuvertsCount');
                const clo = document.getElementById('exercicesCloturesCount');
                if (ouv) ouv.textContent = d2.exercices.filter(e => !e.estCloture).length;
                if (clo) clo.textContent = d2.exercices.filter(e => e.estCloture).length;
            }

            setTimeout(() => this.renderCharts(), 400);
        }, 80);
    }

    _wireDashboardEvents() {
        const container = document.getElementById('dashboardAnalyticsView');
        if (!container) return;

        const btnExport = container.querySelector('#btnExportDashboard');
        if (btnExport) {
            btnExport.replaceWith(btnExport.cloneNode(true));
            container.querySelector('#btnExportDashboard').addEventListener('click', () => this.exportDashboardData());
        }

        container.querySelectorAll('.dashboard-section-toggle').forEach(el => {
            el.addEventListener('click', function() {
                const section = this.closest('.dashboard-section');
                if (section) section.classList.toggle('collapsed');
            });
        });

        container.querySelectorAll('.kpi-card[data-view]').forEach(card => {
            card.addEventListener('click', function() {
                const view = this.getAttribute('data-view');
                if (view && typeof showView === 'function') showView(view);
            });
        });

        container.querySelectorAll('.da-kpi-card[data-view]').forEach(card => {
            card.addEventListener('click', function() {
                const view = this.getAttribute('data-view');
                if (view && typeof showView === 'function') showView(view);
            });
        });

        container.querySelectorAll('.da-breakdown-row[data-view]').forEach(row => {
            row.addEventListener('click', function() {
                const view = this.getAttribute('data-view');
                if (view && typeof showView === 'function') showView(view);
            });
            row.addEventListener('keydown', function(e) {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    const view = this.getAttribute('data-view');
                    if (view && typeof showView === 'function') showView(view);
                }
            });
        });

        container.querySelectorAll('.dashboard-toolbar-link').forEach(link => {
            link.addEventListener('click', function(e) {
                e.preventDefault();
                const view = this.getAttribute('data-view');
                if (view && typeof showView === 'function') showView(view);
            });
        });
    }

    /**
     * Exporter les données du tableau de bord (KPI + résumé) en JSON
     */
    exportDashboardData() {
        const data = this.getCurrentData();
        const kpis = this.calculateKPIs();
        if (!data || !kpis) {
            if (typeof showNotification === 'function') showNotification('Aucune donnée à exporter.', 'info', 3000);
            return;
        }
        const payload = {
            date: new Date().toISOString(),
            societe: data.societe ? { raisonSociale: (data.societe.raisonSociale || data.exerciceActif?.juridique?.raisonSociale) || 'N/A' } : null,
            exerciceActif: data.exerciceActif ? { codeExercice: data.exerciceActif.codeExercice, dateDebut: data.exerciceActif.dateDebut, dateFin: data.exerciceActif.dateFin } : null,
            kpis: kpis
        };
        const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'tableau-de-bord-' + new Date().toISOString().slice(0, 10) + '.json';
        a.click();
        URL.revokeObjectURL(a.href);
        if (typeof showNotification === 'function') showNotification('Rapport exporté (JSON).', 'success', 2500);
    }

    /* ─── Helpers ────────────────────────────────────────────────── */
    _scoreColor(pct) {
        if (pct >= 90) return { stroke: '#10b981', text: '#10b981', bg: 'rgba(16,185,129,.1)', label: 'Excellent', badge: '#10b981' };
        if (pct >= 60) return { stroke: '#f59e0b', text: '#f59e0b', bg: 'rgba(245,158,11,.1)', label: 'À améliorer', badge: '#f59e0b' };
        return { stroke: '#ef4444', text: '#ef4444', bg: 'rgba(239,68,68,.1)', label: 'Incomplet', badge: '#ef4444' };
    }

    _progressBar(pct, color, height = 8) {
        const bg = color === '#10b981' ? 'rgba(16,185,129,.15)' : color === '#f59e0b' ? 'rgba(245,158,11,.15)' : color === '#6366f1' ? 'rgba(99,102,241,.15)' : 'rgba(239,68,68,.15)';
        return `<div style="width:100%;height:${height}px;background:${bg};border-radius:${height}px;overflow:hidden;">
            <div style="width:${pct}%;height:100%;background:${color};border-radius:${height}px;transition:width .6s ease;"></div>
        </div>`;
    }

    formatDateFr(date) {
        if (!date) return '—';
        const d = new Date(date);
        if (isNaN(d.getTime())) return '—';
        return d.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
    }

    /* ─── Vue Tableau de Bord (réécriture complète) ───────────────── */
    generateSocieteHeader(data) {
        const s = data.societe || {};
        const ex = data.exerciceActif;
        const nom = this.escapeHtml(s.raisonSociale || 'Société');
        const forme = this.escapeHtml(s.formeJuridique || '');
        const code = ex ? this.escapeHtml(ex.codeExercice || '—') : '—';
        const periode = ex && ex.dateDebut && ex.dateFin
            ? `${this.formatDateFr(ex.dateDebut)} → ${this.formatDateFr(ex.dateFin)}`
            : 'Période non renseignée';
        const statut = ex
            ? (ex.estCloture ? 'Clôturé' : 'En cours')
            : 'Sans exercice actif';

        return `<section class="dashboard-section" style="margin-bottom:16px;">
            <div class="dashboard-section-body" style="padding:20px;">
                <div style="display:flex;justify-content:space-between;gap:16px;align-items:flex-start;flex-wrap:wrap;">
                    <div>
                        <h2 style="margin:0 0 6px 0;font-size:24px;">Tableau de bord</h2>
                        <div style="font-size:15px;font-weight:700;">${nom}</div>
                        <div style="font-size:13px;color:var(--text-secondary);margin-top:6px;">
                            ${forme ? `${forme} · ` : ''}Exercice ${code} · ${periode}
                        </div>
                    </div>
                    <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
                        <span class="dashboard-toolbar-link" style="pointer-events:none;">${statut}</span>
                        <button id="btnRefreshDashboard" class="da-btn-action" onclick="showView('dashboardAnalytics')" title="Rafraîchir">
                            🔄 Rafraîchir
                        </button>
                        <button id="btnExportDashboard" class="da-btn-action da-btn-action-primary" title="Exporter le rapport">
                            📤 Exporter
                        </button>
                    </div>
                </div>
            </div>
        </section>`;
    }

    generateTopRow(data, kpis) {
        const score = Math.max(0, Math.min(100, Number(kpis.completionRate || 0)));
        const scoreTone = score >= 90 ? '#10b981' : score >= 60 ? '#f59e0b' : '#ef4444';
        const missing = Math.max(0, 100 - score);
        const usersPending = Number(kpis.totalUtilisateursEnAttente || 0);
        const anomalies = Number(kpis.anomaliesCount || 0);
        const navCard = (title, value, subtitle, view, tone) => `
            <div class="da-kpi-card da-nav-card" data-view="${view}" role="button" tabindex="0" style="border:1px solid ${tone}44;">
                <div class="da-kpi-body">
                    <div class="da-kpi-value" style="color:${tone};">${value}</div>
                    <div class="da-kpi-label">${title}</div>
                    <div class="da-kpi-sub">${subtitle}</div>
                </div>
            </div>`;

        return `<section class="dashboard-section" style="margin-bottom:16px;">
            <div class="dashboard-section-body" style="padding:20px;">
                <div style="display:grid;grid-template-columns:1.4fr 1fr;gap:16px;align-items:stretch;">
                    <div style="border:1px solid #64748b;border-radius:12px;padding:16px;background:#fff;">
                        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px;">
                            <strong>Complétion globale</strong>
                            <span style="font-weight:800;color:${scoreTone};">${score}%</span>
                        </div>
                        ${this._progressBar(score, scoreTone, 12)}
                        <p style="margin:10px 0 0 0;color:var(--text-secondary);font-size:13px;">
                            ${missing === 0 ? 'Dossier complet.' : `${missing}% restant à compléter.`}
                        </p>
                    </div>
                    <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;">
                        ${navCard('Exercices', kpis.totalExercices || 0, `${kpis.exercicesOuverts || 0} ouverts`, 'exercices', '#0ea5e9')}
                        ${navCard('Utilisateurs', kpis.totalUtilisateurs || 0, usersPending > 0 ? `${usersPending} en attente` : 'Tous actifs', 'utilisateursMaSociete', '#8b5cf6')}
                        ${navCard('Anomalies', anomalies, anomalies > 0 ? 'Action requise' : 'Aucune critique', 'diagnostic', anomalies > 0 ? '#ef4444' : '#10b981')}
                        ${navCard('Dernière MAJ', this.escapeHtml(kpis.lastUpdate || 'N/A'), 'Exercice actif', 'exercices', '#334155')}
                    </div>
                </div>
            </div>
        </section>`;
    }

    generateDashboardIntro() {
        return `<section class="dashboard-toolbar" style="margin-bottom:16px;">
            <div class="dashboard-toolbar-links">
                <a href="#" class="dashboard-toolbar-link" data-view="maSocieteModules">🧩 Modules</a>
                <a href="#" class="dashboard-toolbar-link" data-view="juridique">⚖️ Juridique</a>
                <a href="#" class="dashboard-toolbar-link" data-view="social">👷 Social</a>
                <a href="#" class="dashboard-toolbar-link" data-view="fiscal">💰 Fiscal</a>
                <a href="#" class="dashboard-toolbar-link" data-view="parametres">⚙️ Paramètres</a>
                <a href="#" class="dashboard-toolbar-link" data-view="diagnostic">🔎 Diagnostic</a>
            </div>
        </section>`;
    }

    generateCompletionBreakdown(data) {
        const ex = data.exerciceActif;
        if (!ex) return '';
        const sc = this.calculateSectionCompletion(ex);
        const values = [sc.juridique, sc.fiscal];
        if (typeof sc.social === 'number') values.push(sc.social);
        const moyenne = values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : 0;
        const toneGlobal = moyenne >= 80 ? '#10b981' : moyenne >= 50 ? '#f59e0b' : '#ef4444';
        const synthese = moyenne >= 80
            ? 'Progression solide.'
            : (moyenne >= 50 ? 'Sections à compléter.' : 'Complétion insuffisante.');

        const line = (label, pct, detail, view) => {
            if (pct === null) {
                return `<div class="da-breakdown-row da-breakdown-inactive">
                    <div class="da-breakdown-info">
                        <div class="da-breakdown-label">${label}</div>
                        <div class="da-breakdown-detail">Non applicable</div>
                    </div>
                    <div class="da-breakdown-pct">N/A</div>
                </div>`;
            }
            const tone = pct >= 80 ? '#10b981' : pct >= 50 ? '#f59e0b' : '#ef4444';
            const statut = pct >= 80 ? 'Bon' : (pct >= 50 ? 'Moyen' : 'Faible');
            return `<div class="da-breakdown-row" data-view="${view}" role="button" tabindex="0">
                <div class="da-breakdown-info">
                    <div class="da-breakdown-label">${label}</div>
                    <div class="da-breakdown-detail">${detail.filled}/${detail.total} champs remplis</div>
                </div>
                <div class="da-breakdown-bar-wrap">${this._progressBar(pct, tone, 10)}</div>
                <div class="da-breakdown-pct" style="color:${tone};">${pct}% · ${statut}</div>
            </div>`;
        };

        return `<section class="dashboard-section" style="margin-bottom:16px;">
            <div class="dashboard-section-header">
                <h3 class="dashboard-section-title">Progression par section</h3>
                <div style="margin-left:auto;font-weight:700;color:${toneGlobal};">Moyenne: ${moyenne}%</div>
            </div>
            <div class="dashboard-section-body" style="padding:16px;">
                <div style="margin-bottom:12px;padding:10px 12px;border:1px solid ${toneGlobal}55;border-radius:10px;background:${toneGlobal === '#10b981' ? 'rgba(16,185,129,.08)' : (toneGlobal === '#f59e0b' ? 'rgba(245,158,11,.1)' : 'rgba(239,68,68,.1)')};color:${toneGlobal};font-weight:600;">
                    ${synthese} Cliquez sur une ligne pour ouvrir la vue correspondante.
                </div>
                <div class="da-breakdown-list">
                    ${line('Juridique', sc.juridique, sc.detail.jur, 'juridique')}
                    ${line('Fiscal', sc.fiscal, sc.detail.fis, 'fiscal')}
                    ${line('Social', sc.social, sc.detail.soc, 'social')}
                </div>
            </div>
        </section>`;
    }

    generateAlertsSection(kpis) {
        if (!kpis.anomaliesCount || kpis.anomaliesCount === 0) return '';
        const preview = (kpis.anomaliesPreview || []).slice(0, 4).map((a) => `
            <li style="margin-bottom:6px;">
                <strong>${this.escapeHtml(a.exerciceLabel || 'N/A')}</strong> — ${this.escapeHtml(a.message || '')}
            </li>
        `).join('');

        return `<section class="dashboard-section" style="margin-bottom:16px;border-color:#ef4444;">
            <div class="dashboard-section-header" style="border-bottom-color:#ef4444;">
                <h3 class="dashboard-section-title">Anomalies critiques (${kpis.anomaliesCount})</h3>
            </div>
            <div class="dashboard-section-body" style="padding:16px;">
                <p style="margin:0 0 10px;color:#b91c1c;">Des anomalies empêchent un fonctionnement optimal. Corrigez-les en priorité.</p>
                ${preview ? `<ul style="margin:0 0 12px 18px;padding:0;">${preview}</ul>` : ''}
                <button class="da-alert-cta" onclick="showView('diagnostic')">Ouvrir le diagnostic</button>
            </div>
        </section>`;
    }

    generateChartsSectionCollapsible() {
        return `<div class="dashboard-section" id="dashboardSectionCharts">
            <div class="dashboard-section-header dashboard-section-toggle" role="button" tabindex="0">
                <span class="dashboard-section-icon">📈</span>
                <h3 class="dashboard-section-title">Analyses graphiques</h3>
                <span class="dashboard-section-chevron">▼</span>
            </div>
            <div class="dashboard-section-body">${this.generateChartsSection()}</div>
        </div>`;
    }

    generateChartsSection() {
        return `<div style="padding:16px;">
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:16px;">
                <div class="card"><div class="card-header"><h4 style="margin:0;">Durée des exercices</h4></div><div class="card-body"><canvas id="exercicesDurationChart" style="max-height:260px;"></canvas></div></div>
                <div class="card"><div class="card-header"><h4 style="margin:0;">Complétion par exercice</h4></div><div class="card-body"><canvas id="completionChart" style="max-height:260px;"></canvas></div></div>
            </div>
            <div style="display:grid;grid-template-columns:320px 1fr;gap:16px;align-items:center;margin-top:16px;">
                <div class="card"><div class="card-body" style="display:flex;justify-content:center;"><canvas id="exercicesDistributionChart" style="max-height:220px;max-width:220px;"></canvas></div></div>
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;">
                    <div class="card"><div class="card-body"><div style="font-size:12px;color:var(--text-secondary);">Exercices ouverts</div><div id="exercicesOuvertsCount" style="font-size:28px;font-weight:800;color:#10b981;">0</div></div></div>
                    <div class="card"><div class="card-body"><div style="font-size:12px;color:var(--text-secondary);">Exercices clôturés</div><div id="exercicesCloturesCount" style="font-size:28px;font-weight:800;color:#ef4444;">0</div></div></div>
                </div>
            </div>
        </div>`;
    }

    generateInfoSectionCollapsible(data, kpis) {
        return `<div class="dashboard-section collapsed" id="dashboardSectionInfo">
            <div class="dashboard-section-header dashboard-section-toggle" role="button" tabindex="0">
                <span class="dashboard-section-icon">📁</span>
                <h3 class="dashboard-section-title">Données détaillées</h3>
                <span class="dashboard-section-chevron">▼</span>
            </div>
            <div class="dashboard-section-body">${this.generateInfoSection(data, kpis || {})}</div>
        </div>`;
    }

    generateInfoSection(data, kpis = {}) {
        const ex = data.exerciceActif;
        if (!ex) return '';
        const j = ex.juridique || {};
        const s = ex.social || {};
        const f = ex.fiscal || {};
        const fmt = (v) => (v ? this.escapeHtml(String(v)) : '—');
        const row = (l, v) => `<div style="display:flex;justify-content:space-between;gap:12px;padding:8px 0;border-bottom:1px dashed #cbd5e1;"><span style="color:var(--text-secondary);">${l}</span><strong>${fmt(v)}</strong></div>`;
        return `<div style="padding:16px;">
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:14px;">
                <div class="card"><div class="card-header"><h4 style="margin:0;">Juridique</h4></div><div class="card-body">${row('Raison sociale', j.raisonSociale)}${row('SIRET', j.siret)}${row('Forme', j.formeJuridique)}${row('RCS', j.numeroRCS)}</div></div>
                <div class="card"><div class="card-header"><h4 style="margin:0;">Fiscal</h4></div><div class="card-body">${row('Régime fiscal', f.regimeFiscal)}${row('Type d\'impôt', f.typeImpot)}${row('TVA', f.regimeTVA)}${row('N° TVA', f.numeroTVA)}</div></div>
                <div class="card"><div class="card-header"><h4 style="margin:0;">Social</h4></div><div class="card-body">${row('URSSAF', s.numeroURSSAF)}${row('Convention', s.conventionCollective)}${row('Code NAF', s.codeNAF)}${row('Utilisateurs', `${kpis.totalUtilisateurs || 0}`)}</div></div>
            </div>
        </div>`;
    }

    /* ─── generateKPISection kept for backward compat ───────────────*/
    generateScoreBlock(kpis) { return ''; }
    generateKPISection(kpis) { return ''; }
    generateKPICardsInner(kpis) { return ''; }
    generateKPICards(kpis) { return ''; }

    /**
     * Rendre les graphiques
     */
    renderCharts(retryCount = 0) {
        const maxRetries = 5;
        const retryDelay = 200;

        if (typeof Chart === 'undefined') {
            console.warn('⚠️ Chart.js non disponible, graphiques non rendus');
            // Afficher un message dans les conteneurs de graphiques
            const chartContainers = document.querySelectorAll('#dashboardAnalyticsView canvas');
            chartContainers.forEach(canvas => {
                const parent = canvas.parentElement;
                if (parent) {
                    parent.innerHTML = '<p style="text-align: center; color: var(--text-secondary); padding: 20px;">Graphique non disponible (Chart.js en cours de chargement...)</p>';
                }
            });
            return;
        }

        // Vérifier que les canvas existent dans le DOM
        const canvas1 = document.getElementById('exercicesDurationChart');
        const canvas2 = document.getElementById('completionChart');
        const canvas3 = document.getElementById('exercicesDistributionChart');

        if (!canvas1 || !canvas2 || !canvas3) {
            if (retryCount < maxRetries) {
                console.log(`⏳ Canvas non trouvés, nouvelle tentative dans ${retryDelay}ms (${retryCount + 1}/${maxRetries})...`);
                setTimeout(() => {
                    this.renderCharts(retryCount + 1);
                }, retryDelay);
                return;
            } else {
                console.warn('⚠️ Canvas non trouvés après plusieurs tentatives. Vérifiez que le HTML a été généré correctement.');
                return;
            }
        }

        try {
            // Graphique: Durée des exercices
            this.renderExercicesDurationChart();

            // Graphique: Taux de complétion
            this.renderCompletionChart();

            // Graphique: Répartition
            this.renderDistributionChart();
        } catch (error) {
            console.error('❌ Erreur lors du rendu des graphiques:', error);
        }
    }

    /**
     * Rendre le graphique de durée des exercices
     */
    renderExercicesDurationChart() {
        if (typeof Chart === 'undefined') {
            console.warn('⚠️ Chart.js non disponible pour renderExercicesDurationChart');
            return;
        }

        const chartData = this.getExercicesChartData();
        if (!chartData || !chartData.labels || chartData.labels.length === 0) {
            console.warn('⚠️ Aucune donnée pour le graphique de durée');
            return;
        }

        const ctx = document.getElementById('exercicesDurationChart');
        if (!ctx) {
            console.warn('⚠️ Canvas exercicesDurationChart non trouvé');
            return;
        }

        try {
            if (this.charts.exercicesDuration) {
                this.charts.exercicesDuration.destroy();
            }

            this.charts.exercicesDuration = new Chart(ctx, {
            type: 'bar',
            data: {
                labels: chartData.labels,
                datasets: [{
                    label: 'Durée (mois)',
                    data: chartData.data,
                    backgroundColor: chartData.colors,
                    borderColor: chartData.colors,
                    borderWidth: 2,
                    borderRadius: 8
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: true,
                plugins: {
                    legend: {
                        display: false
                    }
                },
                scales: {
                    y: {
                        beginAtZero: true,
                        ticks: {
                            stepSize: 1
                        }
                    }
                }
            }
        });
        } catch (error) {
            console.error('❌ Erreur lors du rendu du graphique de durée:', error);
        }
    }

    /**
     * Rendre le graphique de complétion
     */
    renderCompletionChart() {
        if (typeof Chart === 'undefined') {
            console.warn('⚠️ Chart.js non disponible pour renderCompletionChart');
            return;
        }

        const chartData = this.getCompletionChartData();
        if (!chartData || !chartData.labels || chartData.labels.length === 0) {
            console.warn('⚠️ Aucune donnée pour le graphique de complétion');
            return;
        }

        const ctx = document.getElementById('completionChart');
        if (!ctx) {
            console.warn('⚠️ Canvas completionChart non trouvé');
            return;
        }

        try {
            if (this.charts.completion) {
                this.charts.completion.destroy();
            }

            this.charts.completion = new Chart(ctx, {
            type: 'line',
            data: {
                labels: chartData.labels,
                datasets: [{
                    label: 'Taux de complétion (%)',
                    data: chartData.data,
                    borderColor: '#6366f1',
                    backgroundColor: 'rgba(99, 102, 241, 0.1)',
                    borderWidth: 3,
                    fill: true,
                    tension: 0.4,
                    pointRadius: 6,
                    pointBackgroundColor: '#6366f1',
                    pointBorderColor: '#ffffff',
                    pointBorderWidth: 2
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: true,
                plugins: {
                    legend: {
                        display: true,
                        position: 'top'
                    }
                },
                scales: {
                    y: {
                        beginAtZero: true,
                        max: 100,
                        ticks: {
                            callback: function(value) {
                                return value + '%';
                            }
                        }
                    }
                }
            }
        });
        } catch (error) {
            console.error('❌ Erreur lors du rendu du graphique de complétion:', error);
        }
    }

    /**
     * Rendre le graphique de répartition
     */
    renderDistributionChart() {
        if (typeof Chart === 'undefined') {
            console.warn('⚠️ Chart.js non disponible pour renderDistributionChart');
            return;
        }

        const data = this.getCurrentData();
        if (!data) {
            console.warn('⚠️ Aucune donnée pour le graphique de répartition');
            return;
        }

        const exercices = data.exercices || [];
        const ouvert = exercices.filter(e => !e.estCloture).length;
        const cloture = exercices.filter(e => e.estCloture).length;

        if (ouvert === 0 && cloture === 0) {
            console.warn('⚠️ Aucun exercice pour le graphique de répartition');
            return;
        }

        const ctx = document.getElementById('exercicesDistributionChart');
        if (!ctx) {
            console.warn('⚠️ Canvas exercicesDistributionChart non trouvé');
            return;
        }

        try {
            if (this.charts.distribution) {
                this.charts.distribution.destroy();
            }

            this.charts.distribution = new Chart(ctx, {
            type: 'doughnut',
            data: {
                labels: ['Ouverts', 'Clôturés'],
                datasets: [{
                    data: [ouvert, cloture],
                    backgroundColor: ['#10b981', '#ef4444'],
                    borderColor: ['#059669', '#dc2626'],
                    borderWidth: 2
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: true,
                plugins: {
                    legend: {
                        position: 'bottom'
                    }
                }
            }
        });
        } catch (error) {
            console.error('❌ Erreur lors du rendu du graphique de répartition:', error);
        }
    }

    /**
     * Détruire tous les graphiques
     */
    destroyCharts() {
        Object.values(this.charts).forEach(chart => {
            try {
                if (chart && typeof chart.destroy === 'function') {
                    chart.destroy();
                }
            } catch (error) {
                console.warn('⚠️ Erreur lors de la destruction d\'un graphique:', error);
            }
        });
        this.charts = {};
    }
}

// ============================================
// INSTANCE GLOBALE
// ============================================

const dashboardAnalytics = new DashboardAnalytics();
window.dashboardAnalytics = dashboardAnalytics;

console.log('✅ DashboardAnalytics prêt');
