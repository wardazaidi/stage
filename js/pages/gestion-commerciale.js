/**
 * ============================================
 * GESTION COMMERCIALE - VUE HYPER-MODERNE
 * ============================================
 * - SIRET clients : référentiel Siège & établissements uniquement (émetteur = siège société)
 * - Devis : création, transmission, validation, édition des lignes
 * - Factures : transformation des devis validés
 * - Avoirs : partiels ou totaux sur factures validées
 * - Articles : CRUD avec modals
 * - Impression / PDF / Aperçu
 * - Paramètres : premiers numéros par exercice
 */

(function() {
    'use strict';

    /** Échappe le HTML pour prévenir XSS (utilise SecurityUtils.escapeHtml ou fallback). */
    function esc(s) {
        if (typeof window.escapeHtml === 'function') return window.escapeHtml(s);
        if (typeof SecurityUtils !== 'undefined' && SecurityUtils.escapeHtml) return SecurityUtils.escapeHtml(String(s ?? ''));
        var t = String(s ?? '');
        return t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');
    }

    const STORAGE_KEY = 'gestionCommerciale';
    const STORAGE_NUMEROS_KEY = 'gestionCommerciale_numeros';
    var _gcSaveTimer = null;

    function gcGetApiBase() {
        if (typeof window !== 'undefined' && window.FinaxisApiCircuit && window.FinaxisApiCircuit.isOpen()) return '';
        var u = (typeof window !== 'undefined' && window.VITE_API_URL) ? String(window.VITE_API_URL).replace(/\/$/, '') : '';
        return u;
    }

    function gcGetSessionHeaders() {
        var h = { 'Content-Type': 'application/json' };
        var uid = (typeof window !== 'undefined' && window.__FINAXIS_API_USER_ID__) ? window.__FINAXIS_API_USER_ID__ : null;
        var ut = (typeof window !== 'undefined' && window.__FINAXIS_API_USER_TYPE__) ? window.__FINAXIS_API_USER_TYPE__ : null;
        if (uid) h['X-FINAXIS-User-Id'] = uid;
        if (ut) h['X-FINAXIS-User-Type'] = ut;
        return h;
    }

    function gcGetSocieteId() {
        var ctx = getAdminSocieteContexte();
        if (!ctx.societe) return '';
        var s = ctx.societe;
        return String(s.id || s.societeId || '');
    }

    function gcMergePayloadWithNumeros(data) {
        var numeros = getPremiersNumeros();
        return {
            articles: data.articles || [],
            devis: data.devis || [],
            factures: data.factures || [],
            avoirs: data.avoirs || [],
            _numeros: { devis: numeros.devis, facture: numeros.facture, avoir: numeros.avoir }
        };
    }

    function gcApplySnapshotPayload(payload) {
        if (!payload || typeof payload !== 'object') return;
        var ctx = getAdminSocieteContexte();
        if (!ctx.societe) return;
        var exo = ctx.exercice;
        var codeExo = exo ? (exo.codeExercice || exo.id || 'default') : 'default';
        var merged = {
            articles: payload.articles || [],
            devis: payload.devis || [],
            factures: payload.factures || [],
            avoirs: payload.avoirs || []
        };
        try {
            var raw = localStorage.getItem(STORAGE_KEY);
            var all = raw ? JSON.parse(raw) : {};
            all[codeExo] = merged;
            localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
        } catch (e) {
            console.error('gcApplySnapshotPayload', e);
        }
        if (payload._numeros) {
            try {
                var rawN = localStorage.getItem(STORAGE_NUMEROS_KEY);
                var allN = rawN ? JSON.parse(rawN) : {};
                if (!allN[codeExo]) allN[codeExo] = {};
                if (payload._numeros.devis != null) allN[codeExo].devis = payload._numeros.devis;
                if (payload._numeros.facture != null) allN[codeExo].facture = payload._numeros.facture;
                if (payload._numeros.avoir != null) allN[codeExo].avoir = payload._numeros.avoir;
                localStorage.setItem(STORAGE_NUMEROS_KEY, JSON.stringify(allN));
            } catch (e2) {
                console.error('gcApplySnapshotPayload numeros', e2);
            }
        }
    }

    function gcHydrateFromApiIfNeeded(done) {
        var base = gcGetApiBase();
        var sid = gcGetSocieteId();
        if (!base || !sid) {
            if (typeof done === 'function') done();
            return;
        }
        var exo = getAdminSocieteContexte().exercice;
        var codeExo = exo ? (exo.codeExercice || exo.id || 'default') : 'default';
        var url = base + '/api/societes/' + encodeURIComponent(sid) + '/gc/exercice/' + encodeURIComponent(codeExo);
        fetch(url, { method: 'GET', headers: gcGetSessionHeaders(), credentials: 'include' })
            .then(function (r) { return r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status)); })
            .then(function (j) {
                var p = j && j.payload;
                if (p != null && typeof p === 'object' && !Array.isArray(p) && Object.keys(p).length > 0) {
                    gcApplySnapshotPayload(p);
                }
            })
            .catch(function () { /* hors-ligne ou pas d’API : garder le localStorage */ })
            .finally(function () { if (typeof done === 'function') done(); });
    }

    function gcPersistToApiDebounced() {
        var base = gcGetApiBase();
        var sid = gcGetSocieteId();
        if (!base || !sid) return;
        clearTimeout(_gcSaveTimer);
        _gcSaveTimer = setTimeout(function () {
            var exo = getAdminSocieteContexte().exercice;
            var codeExo = exo ? (exo.codeExercice || exo.id || 'default') : 'default';
            var data = getDataExercice();
            var body = gcMergePayloadWithNumeros(data);
            var url = base + '/api/societes/' + encodeURIComponent(sid) + '/gc/exercice/' + encodeURIComponent(codeExo);
            fetch(url, { method: 'PUT', headers: gcGetSessionHeaders(), credentials: 'include', body: JSON.stringify(body) })
                .then(function (r) {
                    if (r.ok && window.FinaxisApiCircuit) window.FinaxisApiCircuit.registerSuccess();
                })
                .catch(function (err) {
                    if (window.FinaxisApiCircuit) window.FinaxisApiCircuit.registerFailure(err);
                });
        }, 400);
    }

    /** Normalise un SIRET (14 chiffres) pour clé unique et comparaison */
    function normSiret(s) {
        if (s == null || s === '') return '';
        const n = String(s).replace(/\D/g, '');
        return n.length === 14 ? n : '';
    }

    /** Ligne de tableau SIRET ; si `options.num` est défini, colonne # en tête. */
    function gcHtmlLigneSiretTableau(s, options) {
        options = options || {};
        const c = s.completude != null ? s.completude : 0;
        const color = c >= 100 ? '#10b981' : c >= 50 ? '#f59e0b' : '#ef4444';
        const numTd = typeof options.num === 'number'
            ? '<td class="gc-siret-num">' + options.num + '</td>'
            : '';
        return '<tr>' + numTd +
            '<td><code class="gc-code">' + esc(s.siret) + '</code></td>' +
            '<td>' + esc(s.denomination || '—') + '</td>' +
            '<td><span class="gc-badge gc-badge-source">' + esc(s.source || '—') + '</span></td>' +
            '<td><span style="font-weight:600;color:' + color + ';">' + c + ' %</span></td></tr>';
    }

    function getTousSiretFromBase() {
        const siretList = new Map();
        // Recharger l'admin depuis le dataManager pour avoir les SIRET à jour (après sauvegarde Informations juridiques, etc.)
        let admin = typeof currentAdmin !== 'undefined' ? currentAdmin : null;
        if (typeof window.dataManager !== 'undefined' && typeof window.dataManager.getCurrentAdministrateur === 'function') {
            const fresh = window.dataManager.getCurrentAdministrateur();
            if (fresh) {
                admin = fresh;
                if (typeof window !== 'undefined') window.currentAdmin = admin;
            }
        }
        if (!admin || !admin.societe) return Array.from(siretList.values());

        const societe = admin.societe;
        const exo = societe.getExerciceActif ? societe.getExerciceActif() : null;
        const codeExo = exo ? exo.codeExercice || exo.id || '' : '';

        const calcJur = typeof calculerCompletudeJuridiqueTotale === 'function' ? calculerCompletudeJuridiqueTotale : () => 0;
        const calcEtab = typeof calculerCompletudeEtablissement === 'function' ? calculerCompletudeEtablissement : () => 0;

        const siretSocieteRaw = societe.siret || (exo && exo.juridique && exo.juridique.siret) || '';
        const siretSociete = normSiret(siretSocieteRaw) || siretSocieteRaw;
        const raisonSociale = societe.raisonSociale || (exo && exo.juridique && exo.juridique.raisonSociale) || 'Société principale';
        if (siretSociete && siretSociete.length === 14) {
            const completude = exo && exo.juridique ? calcJur(exo.juridique) : 0;
            siretList.set(siretSociete, { siret: siretSociete, denomination: raisonSociale, source: 'Société', exercice: codeExo, completude });
        }

        const etabs = exo && exo.juridique && exo.juridique.etablissementsSecondaires ? exo.juridique.etablissementsSecondaires : [];
        etabs.forEach(e => {
            const raw = e.numeroSIRET || e.siret || '';
            const siret = normSiret(raw);
            const denom = e.denomination || e.denom || '';
            if (siret && siret.length === 14 && !siretList.has(siret)) {
                const completude = calcEtab(e);
                siretList.set(siret, { siret, denomination: denom || 'Établissement', source: 'Établissement', exercice: codeExo, completude });
            }
        });

        return Array.from(siretList.values());
    }

    /** SIRET utilisables comme clients (exclut uniquement la société principale = soi-même) */
    function getSiretClients() {
        return getTousSiretFromBase().filter(s => s.source !== 'Société');
    }

    /** Données de l'émetteur : toujours la Société (siège). Utilisé pour devis, factures, avoirs. */
    function getDonneesEmetteur() {
        const tous = getTousSiretFromBase();
        return tous.find(s => s.source === 'Société') || { siret: '', denomination: 'Société principale', source: 'Société' };
    }

    function getAdminSocieteContexte() {
        try {
            if (typeof window.dataManager !== 'undefined' && typeof window.dataManager.getContexteCourant === 'function') {
                const ctx = window.dataManager.getContexteCourant();
                const admin = typeof window.dataManager.getCurrentAdministrateur === 'function'
                    ? window.dataManager.getCurrentAdministrateur()
                    : null;
                const societe = ctx && ctx.societe ? ctx.societe : null;
                const exercice = ctx && ctx.exercice ? ctx.exercice : (societe && societe.getExerciceActif ? societe.getExerciceActif() : null);
                return { admin, societe, exercice };
            }
        } catch (_) {}

        const admin = (typeof currentAdmin !== 'undefined') ? currentAdmin : null;
        const societe = admin && admin.societe ? admin.societe : null;
        const exercice = societe && societe.getExerciceActif ? societe.getExerciceActif() : null;
        return { admin, societe, exercice };
    }

    /**
     * Valide que la société est complète à 100 % et, si clientInfo fourni, que le client est complet à 100 %.
     * @param {object|null} clientInfo - { siret, denomination, source } ou null pour vérifier uniquement la société
     * @returns {{ ok: boolean, message: string }}
     */
    function gcValiderSocieteEtClient(clientInfo) {
        const { societe, exercice: exo } = getAdminSocieteContexte();
        if (!societe) {
            return { ok: false, message: 'Aucune société chargée.' };
        }
        if (!exo || !exo.juridique) {
            return { ok: false, message: 'Exercice ou données juridiques manquants.' };
        }
        const calcJur = typeof calculerCompletudeJuridiqueTotale === 'function' ? calculerCompletudeJuridiqueTotale(exo.juridique) : 100;
        if (calcJur !== 100) {
            return { ok: false, message: 'La société doit être complète à 100 % pour établir un devis ou une facture. Complétude actuelle : ' + calcJur + ' %. Complétez les Informations Juridiques.' };
        }
        if (!clientInfo || !clientInfo.siret) return { ok: true, message: '' };
        const siretNorm = String(clientInfo.siret || '').replace(/\D/g, '');
        if (siretNorm.length !== 14) return { ok: false, message: 'SIRET client invalide.' };
        const j = exo.juridique;
        const calcEtab = typeof calculerCompletudeEtablissement === 'function' ? calculerCompletudeEtablissement : null;
        const etabs = j.etablissementsSecondaires || [];
        const e = etabs.find(x => {
            const raw = x.numeroSIRET || x.siret || '';
            const n = String(raw).replace(/\D/g, '');
            return n === siretNorm && n.length === 14;
        });
        if (!e) {
            return { ok: false, message: 'Ce SIRET ne correspond à aucun établissement du dossier (vue Siège & établissements).' };
        }
        const completude = calcEtab ? calcEtab(e) : 0;
        if (completude !== 100) {
            const label = clientInfo.denomination || clientInfo.siret;
            return { ok: false, message: 'Le client « ' + label + ' » doit être complet à 100 % pour être facturé. Complétude actuelle : ' + completude + ' %. Complétez la fiche dans Siège & établissements.' };
        }
        return { ok: true, message: '' };
    }

    function getDataExercice() {
        const { societe, exercice: exo } = getAdminSocieteContexte();
        if (!societe) return { articles: [], devis: [], factures: [], avoirs: [] };
        const codeExo = exo ? (exo.codeExercice || exo.id || 'default') : 'default';
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            const data = raw ? JSON.parse(raw) : {};
            return data[codeExo] || { articles: [], devis: [], factures: [], avoirs: [] };
        } catch (e) {
            return { articles: [], devis: [], factures: [], avoirs: [] };
        }
    }

    function saveDataExercice(data) {
        const { societe, exercice: exo } = getAdminSocieteContexte();
        if (!societe) return;
        const codeExo = exo ? (exo.codeExercice || exo.id || 'default') : 'default';
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            const all = raw ? JSON.parse(raw) : {};
            all[codeExo] = data;
            localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
            gcPersistToApiDebounced();
        } catch (e) {
            console.error('Erreur sauvegarde gestion commerciale:', e);
        }
    }

    function getPremiersNumeros() {
        const { societe, exercice: exo } = getAdminSocieteContexte();
        if (!societe) return { devis: 1, facture: 1, avoir: 1 };
        const codeExo = exo ? (exo.codeExercice || exo.id || 'default') : 'default';
        try {
            const raw = localStorage.getItem(STORAGE_NUMEROS_KEY);
            const data = raw ? JSON.parse(raw) : {};
            const exoNum = data[codeExo] || {};
            return {
                devis: parseInt(exoNum.devis, 10) || 1,
                facture: parseInt(exoNum.facture, 10) || 1,
                avoir: parseInt(exoNum.avoir, 10) || 1
            };
        } catch (e) {
            return { devis: 1, facture: 1, avoir: 1 };
        }
    }

    function incNumeros(type) {
        const { societe, exercice: exo } = getAdminSocieteContexte();
        if (!societe) return;
        const codeExo = exo ? (exo.codeExercice || exo.id || 'default') : 'default';
        const raw = localStorage.getItem(STORAGE_NUMEROS_KEY);
        const all = raw ? JSON.parse(raw) : {};
        if (!all[codeExo]) all[codeExo] = {};
        const numeros = getPremiersNumeros();
        if (type === 'devis') all[codeExo].devis = (numeros.devis || 1) + 1;
        if (type === 'facture') all[codeExo].facture = (numeros.facture || 1) + 1;
        if (type === 'avoir') all[codeExo].avoir = (numeros.avoir || 1) + 1;
        localStorage.setItem(STORAGE_NUMEROS_KEY, JSON.stringify(all));
        gcPersistToApiDebounced();
    }

    function gcRecalcMontants(doc) {
        let totalHT = 0, totalTVA = 0;
        (doc.lignes || []).forEach(l => {
            const qty = parseFloat(l.quantite) || 0;
            const puHT = parseFloat(l.prixUnitaireHT ?? l.prixUnitaire) || 0;
            const taux = parseFloat(l.tauxTVA) || 20;
            const mtHT = qty * puHT;
            const mtTVA = Math.round(mtHT * taux / 100 * 100) / 100;
            totalHT += mtHT;
            totalTVA += mtTVA;
        });
        doc.montantHT = Math.round(totalHT * 100) / 100;
        doc.montantTVA = totalTVA;
        doc.montantTTC = Math.round((doc.montantHT + doc.montantTVA) * 100) / 100;
        return doc;
    }

    function gcShowModal(id, show) {
        const el = document.getElementById(id);
        if (!el) return;
        el.classList.toggle('hidden', !show);
    }

    function gcNotification(msg, type) {
        if (typeof showNotification === 'function') showNotification(msg, type || 'success');
    }

    /** Affiche un message avec un lien pour aller dans Données incomplètes (nouveau devis bloqué) */
    function gcNotificationAvecLienDonneesIncompletes(message) {
        const modalId = 'gcModalDonneesIncompletes_' + Date.now();
        const msgEscaped = esc(message);
        const modalHtml = `
            <div class="modal-overlay gc-modal-overlay" id="${modalId}" style="position: fixed; top: 0; left: 0; right: 0; bottom: 0; background: rgba(0, 0, 0, 0.6); backdrop-filter: blur(4px); display: flex; align-items: center; justify-content: center; padding: 20px; z-index: 10000;">
                <div class="modal" style="max-width: 560px; width: 100%; border-radius: 24px; overflow: hidden; box-shadow: 0 20px 60px rgba(0, 0, 0, 0.3); background: #fff;" onclick="event.stopPropagation()">
                    <div class="modal-header" style="background: linear-gradient(135deg, #f59e0b 0%, #d97706 100%); padding: 24px; color: white;">
                        <h3 style="margin: 0; font-size: 20px; font-weight: 700;">⚠️ Nouveau devis — données incomplètes</h3>
                    </div>
                    <div class="modal-body" style="padding: 24px; font-size: 15px; line-height: 1.6; color: var(--text-primary, #0f172a);">
                        <p style="margin: 0 0 20px;">${msgEscaped}</p>
                        <a href="#" onclick="document.getElementById('${modalId}')?.remove(); if(typeof showView==='function') showView('juridique'); return false;" style="display: inline-flex; align-items: center; gap: 8px; padding: 12px 20px; background: linear-gradient(135deg, #ef4444 0%, #dc2626 100%); color: white; border-radius: 12px; font-weight: 600; text-decoration: none; font-size: 14px; box-shadow: 0 4px 12px rgba(239,68,68,0.3); transition: transform 0.2s, box-shadow 0.2s;" onmouseover="this.style.transform='translateY(-2px)'; this.style.boxShadow='0 6px 16px rgba(239,68,68,0.4)';" onmouseout="this.style.transform='translateY(0)'; this.style.boxShadow='0 4px 12px rgba(239,68,68,0.3)';">
                            ⚖️ Aller au Juridique
                        </a>
                    </div>
                    <div class="modal-footer" style="padding: 16px 24px; background: #f8fafc; border-top: 1px solid #e5e7eb; display: flex; justify-content: flex-end;">
                        <button type="button" onclick="document.getElementById('${modalId}')?.remove();" style="padding: 10px 24px; background: #64748b; color: white; border: none; border-radius: 10px; font-weight: 600; cursor: pointer;">Fermer</button>
                    </div>
                </div>
            </div>
        `;
        const temp = document.createElement('div');
        temp.innerHTML = modalHtml;
        document.body.appendChild(temp.firstElementChild);
    }

    function gcGenererRefArticle() {
        const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
        const data = getDataExercice();
        const refs = new Set((data.articles || []).map(a => (a.reference || '').toUpperCase()));
        let ref;
        do {
            ref = '';
            for (let i = 0; i < 7; i++) ref += chars.charAt(Math.floor(Math.random() * chars.length));
        } while (refs.has(ref));
        return ref;
    }

    function gcArticleGetMontants(article) {
        let ht = parseFloat(article.prixHT);
        const taux = parseFloat(article.tauxTVA);
        if (isNaN(ht) && article.prixTTC != null) {
            ht = (parseFloat(article.prixTTC) || 0) / (1 + (isNaN(taux) ? 20 : taux) / 100);
        }
        if (isNaN(ht)) ht = 0;
        const tTaux = isNaN(taux) ? 20 : taux;
        const tva = Math.round(ht * tTaux / 100 * 100) / 100;
        const ttc = Math.round((ht + tva) * 100) / 100;
        return { ht, tva, ttc, taux: tTaux };
    }

    window.initGestionCommercialeView = function() {
        const container = document.getElementById('gestionCommercialeView');
        if (!container) return;
        document.querySelectorAll('body > .gc-modal-overlay').forEach(m => m.remove());

        if (typeof ViewLayout !== 'undefined' && ViewLayout.injectViewLayout && !container.querySelector('.view-hero-system')) {
            ViewLayout.injectViewLayout(container, 'gestionCommerciale', '<div class="gc-modern-wrapper"><p style="padding:20px;color:var(--text-secondary);">Chargement...</p></div>');
        }
        const contentTarget = container.querySelector('.view-content') || container;

        gcHydrateFromApiIfNeeded(function () {

        const siretList = getTousSiretFromBase();
        const rowsSociete = siretList.filter(function (s) { return s.source === 'Société'; });
        const rowsAutres = siretList.filter(function (s) { return s.source !== 'Société'; });
        const siretClients = getSiretClients();
        const data = getDataExercice();
        const numeros = getPremiersNumeros();
        const exo = getAdminSocieteContexte().exercice;
        const codeExo = exo ? (exo.codeExercice || exo.id || 'N/A') : 'N/A';

        const html = `
            <div class="gc-modern-wrapper">
                <!-- Stats -->
                <div class="gc-stats">
                    <div class="gc-stat-card gc-stat-siret">
                        <span class="gc-stat-icon">🔢</span>
                        <span class="gc-stat-value">${siretList.length}</span>
                        <span class="gc-stat-label">SIRET</span>
                    </div>
                    <div class="gc-stat-card gc-stat-articles">
                        <span class="gc-stat-icon">📦</span>
                        <span class="gc-stat-value">${data.articles.length}</span>
                        <span class="gc-stat-label">Articles</span>
                    </div>
                    <div class="gc-stat-card gc-stat-devis">
                        <span class="gc-stat-icon">📄</span>
                        <span class="gc-stat-value">${data.devis.length}</span>
                        <span class="gc-stat-label">Devis</span>
                    </div>
                    <div class="gc-stat-card gc-stat-factures">
                        <span class="gc-stat-icon">🧾</span>
                        <span class="gc-stat-value">${data.factures.length}</span>
                        <span class="gc-stat-label">Factures</span>
                    </div>
                    <div class="gc-stat-card gc-stat-avoirs">
                        <span class="gc-stat-icon">↩️</span>
                        <span class="gc-stat-value">${data.avoirs.length}</span>
                        <span class="gc-stat-label">Avoirs</span>
                    </div>
                </div>

                <!-- Tabs -->
                <div class="gc-tabs">
                    <button class="gc-tab active" data-tab="siret" onclick="gcSwitchTab('siret')">
                        <span class="gc-tab-icon">🔢</span>
                        <span>SIRET</span>
                        <span class="gc-tab-badge">${siretList.length}</span>
                    </button>
                    <button class="gc-tab" data-tab="articles" onclick="gcSwitchTab('articles')">
                        <span class="gc-tab-icon">📦</span>
                        <span>Articles</span>
                        <span class="gc-tab-badge">${data.articles.length}</span>
                    </button>
                    <button class="gc-tab" data-tab="devis" onclick="gcSwitchTab('devis')">
                        <span class="gc-tab-icon">📄</span>
                        <span>Devis</span>
                        <span class="gc-tab-badge">${data.devis.length}</span>
                    </button>
                    <button class="gc-tab" data-tab="factures" onclick="gcSwitchTab('factures')">
                        <span class="gc-tab-icon">🧾</span>
                        <span>Factures</span>
                        <span class="gc-tab-badge">${data.factures.length}</span>
                    </button>
                    <button class="gc-tab" data-tab="avoirs" onclick="gcSwitchTab('avoirs')">
                        <span class="gc-tab-icon">↩️</span>
                        <span>Avoirs</span>
                        <span class="gc-tab-badge">${data.avoirs.length}</span>
                    </button>
                </div>

                <!-- Panneaux -->
                <div class="gc-panes">
                    <div id="gcPaneSiret" class="gc-pane gc-pane-siret active">
                        <div class="gc-card">
                            <h3 class="gc-card-title">📋 SIRET disponibles</h3>
                            <p class="gc-card-desc">Le <strong>siège (Société)</strong> est l’émetteur ; les autres lignes sont les <strong>unités locales enregistrées dans Siège & établissements</strong> (#1, #2…).</p>
                            ${siretList.length === 0 ? `
                            <div class="gc-empty-state">
                                <div class="gc-empty-icon">🔢</div>
                                <p class="gc-empty-title">Aucun SIRET disponible</p>
                                <p class="gc-empty-desc">Renseignez au minimum le SIRET siège (juridique) et vos établissements dans Siège & établissements.</p>
                                <button type="button" class="gc-btn gc-btn-primary" onclick="showView('etablissements')">Ouvrir Siège & établissements</button>
                            </div>` : `
                            ${rowsSociete.length ? `
                            <div class="gc-siret-section gc-siret-section--societe">
                                <h4 class="gc-siret-section-title">🏢 Société (siège) — émetteur</h4>
                                <div class="gc-table-wrap">
                                    <table class="gc-table">
                                        <thead><tr><th>SIRET</th><th>Dénomination</th><th>Source</th><th>Complétion</th></tr></thead>
                                        <tbody>
                                            ${rowsSociete.map(function (s) { return gcHtmlLigneSiretTableau(s, {}); }).join('')}
                                        </tbody>
                                    </table>
                                </div>
                            </div>` : ''}
                            ${rowsAutres.length ? `
                            <div class="gc-siret-section gc-siret-section--autres">
                                <h4 class="gc-siret-section-title">Établissements (clients potentiels) <span class="gc-siret-count">(${rowsAutres.length})</span></h4>
                                <div class="gc-table-wrap">
                                    <table class="gc-table">
                                        <thead><tr><th class="gc-siret-th-num">#</th><th>SIRET</th><th>Dénomination</th><th>Source</th><th>Complétion</th></tr></thead>
                                        <tbody>
                                            ${rowsAutres.map(function (s, i) { return gcHtmlLigneSiretTableau(s, { num: i + 1 }); }).join('')}
                                        </tbody>
                                    </table>
                                </div>
                            </div>` : ''}
                            `}
                        </div>
                    </div>

                    <div id="gcPaneArticles" class="gc-pane gc-pane-articles">
                        <div class="gc-card">
                            <div class="gc-card-header">
                                <h3 class="gc-card-title">📦 Articles</h3>
                                <button type="button" class="gc-btn gc-btn-success" onclick="gcOpenModalArticle()">➕ Nouvel article</button>
                            </div>
                            <div id="gcArticlesList">${gcRenderArticlesList(data.articles)}</div>
                        </div>
                    </div>

                    <div id="gcPaneDevis" class="gc-pane gc-pane-devis">
                        <div class="gc-card">
                            <div class="gc-card-header">
                                <h3 class="gc-card-title">📄 Devis</h3>
                                <button type="button" class="gc-btn gc-btn-success" onclick="gcOpenModalNouveauDevis()">➕ Nouveau devis</button>
                            </div>
                            <p class="gc-card-desc">Prochains numéros : Devis ${numeros.devis}, Facture ${numeros.facture}, Avoir ${numeros.avoir}</p>
                            <div id="gcDevisList">${gcRenderDevisList(data.devis)}</div>
                        </div>
                    </div>

                    <div id="gcPaneFactures" class="gc-pane gc-pane-factures">
                        <div class="gc-card">
                            <h3 class="gc-card-title">🧾 Factures</h3>
                            <p class="gc-card-desc">Issues des devis validés. Créer des avoirs partiels ou totaux.</p>
                            <div id="gcFacturesList">${gcRenderFacturesList(data.factures)}</div>
                        </div>
                    </div>

                    <div id="gcPaneAvoirs" class="gc-pane gc-pane-avoirs">
                        <div class="gc-card">
                            <h3 class="gc-card-title">↩️ Avoirs</h3>
                            <p class="gc-card-desc">Avoirs partiels ou totaux sur factures validées.</p>
                            <div id="gcAvoirsList">${gcRenderAvoirsList(data.avoirs)}</div>
                        </div>
                    </div>
                </div>

                <!-- Paramètres -->
                <div class="gc-params-bar">
                    <span class="gc-params-icon">⚙️</span>
                    <span>Premiers numéros : <strong>Devis ${numeros.devis}</strong>, <strong>Facture ${numeros.facture}</strong>, <strong>Avoir ${numeros.avoir}</strong></span>
                    <button type="button" class="gc-btn gc-btn-outline gc-btn-sm" onclick="showView('parametres'); setTimeout(function(){ var el = document.getElementById('paramGestionCommercialeSection'); if(el) el.scrollIntoView(); }, 400);">Paramètres</button>
                </div>
                </div>

            <!-- Modal Article -->
            <div id="gcModalArticle" class="modal-overlay gc-modal-overlay hidden">
                <div class="modal gc-modal gc-modal-lg">
                    <div class="modal-header">
                        <h3 id="gcModalArticleTitle">Nouvel article</h3>
                        <button type="button" class="modal-close" onclick="gcCloseModalArticle()">×</button>
                    </div>
                    <div class="modal-body">
                        <div class="form-group">
                            <label for="gcArticleRef">Référence</label>
                            <input type="text" id="gcArticleRef" class="form-input" placeholder="Générée automatiquement (7 caractères)" maxlength="7">
                        </div>
                        <div class="form-group">
                            <label for="gcArticleDes">Désignation *</label>
                            <input type="text" id="gcArticleDes" class="form-input" placeholder="Nom de l'article" required>
                        </div>
                        <div class="form-group">
                            <label for="gcArticlePrixHT">Prix unitaire HT (€) *</label>
                            <input type="number" id="gcArticlePrixHT" class="form-input" step="0.01" min="0" value="0" required oninput="gcArticleUpdateMontants()">
                        </div>
                        <div class="form-group">
                            <label for="gcArticleTauxTVA">Taux TVA appliqué</label>
                            <select id="gcArticleTauxTVA" class="form-input form-select" onchange="gcArticleUpdateMontants()">
                                <option value="20">20 %</option>
                                <option value="10">10 %</option>
                                <option value="5.5">5,5 %</option>
                                <option value="2.1">2,1 %</option>
                                <option value="0">0 %</option>
                            </select>
                        </div>
                        <div class="gc-article-montants" style="padding: 16px; background: #f8fafc; border-radius: 12px; border: 1px solid var(--border-color); margin-top: 16px;">
                            <div class="form-group" style="margin-bottom: 8px;"><strong>Montant HT :</strong> <span id="gcArticleMontantHT">0,00 €</span></div>
                            <div class="form-group" style="margin-bottom: 8px;"><strong>Montant TVA :</strong> <span id="gcArticleMontantTVA">0,00 €</span></div>
                            <div class="form-group" style="margin-bottom: 0;"><strong>Montant TTC :</strong> <span id="gcArticleMontantTTC">0,00 €</span></div>
                        </div>
                    </div>
                    <div class="modal-footer" style="display: flex; gap: 12px; justify-content: flex-end;">
                        <button type="button" class="gc-btn gc-btn-outline" onclick="gcCloseModalArticle()" style="padding: 12px 24px;">FERMER</button>
                        <span class="gc-btn gc-btn-outline" style="padding: 12px 24px; cursor: default;">Auto-save activé</span>
                    </div>
                </div>
                </div>

            <!-- Modal Nouveau Devis -->
            <div id="gcModalNouveauDevis" class="modal-overlay gc-modal-overlay hidden">
                <div class="modal gc-modal gc-modal-lg">
                    <div class="modal-header">
                        <h3>Nouveau devis</h3>
                        <button type="button" class="modal-close" onclick="gcCloseModalNouveauDevis()">×</button>
                    </div>
                    <div class="modal-body">
                        <div class="form-group">
                            <label for="gcDevisClient">Client *</label>
                            <select id="gcDevisClient" class="form-input form-select">
                                <option value="">— Sélectionner —</option>
                                ${siretClients.map((s, i) => `<option value="${i}">${s.denomination || s.siret} (${s.siret})</option>`).join('')}
                            </select>
                            <small style="color: var(--text-secondary); font-size: 12px;">La société principale (siège) est exclue comme client. Liste des SIRET issue uniquement des fiches <strong>Siège & établissements</strong>.</small>
                        </div>
                        <div class="form-group">
                            <label>Lignes du devis</label>
                            <div id="gcDevisLignesList" class="gc-devis-lignes"></div>
                            <button type="button" class="gc-btn gc-btn-outline gc-btn-sm" onclick="gcDevisAddLigne()" style="margin-top: 12px;">➕ Ajouter une ligne</button>
                        </div>
                        <div id="gcDevisTotaux" class="gc-devis-totaux">
                            <div class="gc-totaux-row"><span>Montant HT</span><span id="gcDevisHT">0,00 €</span></div>
                            <div class="gc-totaux-row"><span>Montant TVA</span><span id="gcDevisTVA">0,00 €</span></div>
                            <div class="gc-totaux-row gc-totaux-ttc"><span>Montant TTC</span><span id="gcDevisTTC">0,00 €</span></div>
                        </div>
                    </div>
                    <div class="modal-footer">
                        <button type="button" class="gc-btn gc-btn-outline" onclick="gcCloseModalNouveauDevis()">Annuler</button>
                        <button type="button" class="gc-btn gc-btn-success" onclick="gcCreateDevisFromModal()">Créer le devis</button>
                    </div>
                </div>
                </div>

            <!-- Modal Édition Devis (lignes) -->
            <div id="gcModalEditDevis" class="modal-overlay gc-modal-overlay hidden">
                <div class="modal gc-modal gc-modal-lg">
                    <div class="modal-header">
                        <h3 id="gcModalEditDevisTitle">Éditer le devis</h3>
                        <button type="button" class="modal-close" onclick="gcCloseModalEditDevis()">×</button>
                    </div>
                    <div class="modal-body">
                        <div class="form-group">
                            <label>Lignes</label>
                            <div id="gcEditDevisLignesList" class="gc-devis-lignes"></div>
                            <button type="button" class="gc-btn gc-btn-outline gc-btn-sm" onclick="gcEditDevisAddLigne()" style="margin-top: 12px;">➕ Ajouter une ligne</button>
                        </div>
                        <div id="gcEditDevisTotaux" class="gc-devis-totaux">
                            <div class="gc-totaux-row"><span>Montant HT</span><span id="gcEditDevisHT">0,00 €</span></div>
                            <div class="gc-totaux-row"><span>Montant TVA</span><span id="gcEditDevisTVA">0,00 €</span></div>
                            <div class="gc-totaux-row gc-totaux-ttc"><span>Montant TTC</span><span id="gcEditDevisTTC">0,00 €</span></div>
                        </div>
                    </div>
                    <div class="modal-footer">
                        <button type="button" class="gc-btn gc-btn-outline" onclick="gcCloseModalEditDevis()">Fermer</button>
                        <span class="gc-btn gc-btn-outline" style="cursor: default;">Auto-save activé</span>
                    </div>
                </div>
                </div>

            <!-- Modal Avoir partiel -->
            <div id="gcModalAvoirPartiel" class="modal-overlay gc-modal-overlay hidden">
                <div class="modal gc-modal">
                    <div class="modal-header">
                        <h3>Avoir partiel</h3>
                        <button type="button" class="modal-close" onclick="gcCloseModalAvoirPartiel()">×</button>
                    </div>
                    <div class="modal-body">
                        <div class="form-group">
                            <label for="gcAvoirMontant">Montant TTC (€) *</label>
                            <input type="number" id="gcAvoirMontant" class="form-input" step="0.01" min="0" value="0" required>
                            <small id="gcAvoirMontantMax"></small>
                        </div>
                    </div>
                    <div class="modal-footer">
                        <button type="button" class="gc-btn gc-btn-outline" onclick="gcCloseModalAvoirPartiel()">Annuler</button>
                        <button type="button" class="gc-btn gc-btn-primary" onclick="gcConfirmAvoirPartiel()">Créer l'avoir</button>
                    </div>
                </div>
            </div>
        `;

        contentTarget.innerHTML = html;

        // Inject modals into body for z-index
        const modals = contentTarget.querySelectorAll('.modal-overlay');
        modals.forEach(m => document.body.appendChild(m));

        window.gcSwitchTab('siret');

        // Store editing indices
        window._gcArticleEditIdx = null;
        window._gcDevisEditIdx = null;
        window._gcAvoirFactureIdx = null;

        });
    };

    function gcArticleEstUtilise(reference) {
        const data = getDataExercice();
        const refNorm = (reference || '').trim().toUpperCase();
        if (!refNorm) return false;
        const usedInDevis = (data.devis || []).some(d => (d.lignes || []).some(l => (l.articleRef || '').trim().toUpperCase() === refNorm));
        const usedInFactures = (data.factures || []).some(f => (f.lignes || []).some(l => (l.articleRef || '').trim().toUpperCase() === refNorm));
        return usedInDevis || usedInFactures;
    }

    function gcRenderArticlesList(articles) {
        if (!articles || articles.length === 0) return '<div class="gc-empty-state gc-empty-inline"><p>Aucun article. Cliquez sur "Nouvel article".</p></div>';
        return `<div class="gc-table-wrap"><table class="gc-table"><thead><tr><th>Réf</th><th>Désignation</th><th>HT</th><th>TVA</th><th>TTC</th><th>Taux</th><th>Actions</th></tr></thead><tbody>
            ${articles.map((a, i) => {
                const m = gcArticleGetMontants(a);
                const utilise = gcArticleEstUtilise(a.reference);
                const btnSuppr = utilise
                    ? `<button type="button" class="gc-btn gc-btn-sm gc-btn-danger" disabled title="Cet article est utilisé dans un devis, une facture ou un avoir et ne peut pas être supprimé." style="opacity: 0.6; cursor: not-allowed;">Supprimer</button>`
                    : `<button type="button" class="gc-btn gc-btn-sm gc-btn-danger" onclick="gcDeleteArticle(${i})">Supprimer</button>`;
                return `<tr><td><code class="gc-code">${a.reference || '—'}</code></td><td>${a.designation || '—'}</td><td class="gc-num">${m.ht.toFixed(2)} €</td><td class="gc-num">${m.tva.toFixed(2)} €</td><td class="gc-num">${m.ttc.toFixed(2)} €</td><td>${m.taux} %</td><td><div class="gc-actions"><button type="button" class="gc-btn gc-btn-sm gc-btn-outline" onclick="gcEditArticle(${i})">Modifier</button>${btnSuppr}</div></td></tr>`;
            }).join('')}
        </tbody></table></div>`;
    }

    function gcRenderDevisList(devis) {
        if (!devis || devis.length === 0) return '<div class="gc-empty-state gc-empty-inline"><p>Aucun devis.</p></div>';
        return `<div class="gc-table-wrap"><table class="gc-table"><thead><tr><th>N°</th><th>Client</th><th>Montant TTC</th><th>Statut</th><th>Actions</th></tr></thead><tbody>
            ${devis.map((d, i) => {
                const statut = d.statut || 'Brouillon';
                const statutClass = statut === 'Validé' ? 'gc-badge-success' : statut === 'Transmis' ? 'gc-badge-warning' : 'gc-badge-muted';
                let actions = '';
                if (statut === 'Brouillon') {
                    actions += `<button type="button" class="gc-btn gc-btn-sm gc-btn-primary" onclick="gcEditDevisLignes(${i})">✏️ Modifier</button>`;
                    actions += `<button type="button" class="gc-btn gc-btn-sm gc-btn-success" onclick="gcTransmettreDevis(${i})">Transmettre</button>`;
                    actions += `<button type="button" class="gc-btn gc-btn-sm gc-btn-success" onclick="gcValiderDevis(${i})">Valider</button>`;
                } else if (statut === 'Transmis') {
                    actions += `<button type="button" class="gc-btn gc-btn-sm gc-btn-success" onclick="gcValiderDevis(${i})">Valider</button>`;
                } else if (statut === 'Validé') {
                    actions += `<button type="button" class="gc-btn gc-btn-sm gc-btn-success" onclick="gcTransformerEnFacture(${i})">→ Facture</button>`;
                }
                actions += `<button type="button" class="gc-btn gc-btn-sm gc-btn-outline" onclick="gcApercuDocument('devis',${i})">👁 Aperçu</button>`;
                actions += `<button type="button" class="gc-btn gc-btn-sm gc-btn-outline" onclick="gcImprimerDocument('devis',${i})">🖨 Imprimer</button>`;
                actions += `<button type="button" class="gc-btn gc-btn-sm gc-btn-outline" onclick="gcGenererPDF('devis',${i})">📄 PDF</button>`;
                return `<tr><td><strong>${d.numero || '—'}</strong></td><td>${d.clientDenomination || d.clientSiret || '—'}</td><td class="gc-num">${(d.montantTTC || 0).toFixed(2)} €</td><td><span class="gc-badge ${statutClass}">${statut}</span></td><td><div class="gc-actions">${actions}</div></td></tr>`;
            }).join('')}
        </tbody></table></div>`;
    }

    function gcRenderFacturesList(factures) {
        if (!factures || factures.length === 0) return '<div class="gc-empty-state gc-empty-inline"><p>Aucune facture.</p></div>';
        return `<div class="gc-table-wrap"><table class="gc-table"><thead><tr><th>N°</th><th>Client</th><th>Montant TTC</th><th>Statut</th><th>Actions</th></tr></thead><tbody>
            ${factures.map((f, i) => {
                const actions = `<button type="button" class="gc-btn gc-btn-sm gc-btn-primary" onclick="gcCreerAvoir(${i}, 'total')">Avoir total</button><button type="button" class="gc-btn gc-btn-sm gc-btn-outline" onclick="gcOpenModalAvoirPartiel(${i})">Avoir partiel</button><button type="button" class="gc-btn gc-btn-sm gc-btn-outline" onclick="gcApercuDocument('facture',${i})">👁 Aperçu</button><button type="button" class="gc-btn gc-btn-sm gc-btn-outline" onclick="gcImprimerDocument('facture',${i})">🖨 Imprimer</button><button type="button" class="gc-btn gc-btn-sm gc-btn-outline" onclick="gcGenererPDF('facture',${i})">📄 PDF</button>`;
                return `<tr><td><strong>${f.numero || '—'}</strong></td><td>${f.clientDenomination || f.clientSiret || '—'}</td><td class="gc-num">${(f.montantTTC || 0).toFixed(2)} €</td><td><span class="gc-badge gc-badge-success">Validée</span></td><td><div class="gc-actions">${actions}</div></td></tr>`;
            }).join('')}
        </tbody></table></div>`;
    }

    function gcRenderAvoirsList(avoirs) {
        if (!avoirs || avoirs.length === 0) return '<div class="gc-empty-state gc-empty-inline"><p>Aucun avoir.</p></div>';
        return `<div class="gc-table-wrap"><table class="gc-table"><thead><tr><th>N°</th><th>Facture liée</th><th>Montant TTC</th><th>Type</th><th>Actions</th></tr></thead><tbody>
            ${avoirs.map((a, i) => `<tr><td><strong>${a.numero || '—'}</strong></td><td>${a.factureNumero || '—'}</td><td class="gc-num">${(a.montantTTC || 0).toFixed(2)} €</td><td><span class="gc-badge">${a.type === 'partiel' ? 'Partiel' : 'Total'}</span></td><td><div class="gc-actions"><button type="button" class="gc-btn gc-btn-sm gc-btn-outline" onclick="gcApercuDocument('avoir',${i})">👁 Aperçu</button><button type="button" class="gc-btn gc-btn-sm gc-btn-outline" onclick="gcImprimerDocument('avoir',${i})">🖨 Imprimer</button><button type="button" class="gc-btn gc-btn-sm gc-btn-outline" onclick="gcGenererPDF('avoir',${i})">📄 PDF</button></div></td></tr>`).join('')}
        </tbody></table></div>`;
    }

    window.gcSwitchTab = function(tab) {
        document.querySelectorAll('.gc-pane').forEach(p => p.classList.remove('active'));
        document.querySelectorAll('.gc-tab').forEach(b => b.classList.remove('active'));
        const pane = document.getElementById('gcPane' + tab.charAt(0).toUpperCase() + tab.slice(1));
        const btn = document.querySelector('.gc-tab[data-tab="' + tab + '"]');
        if (pane) pane.classList.add('active');
        if (btn) btn.classList.add('active');
    };

    // --- Articles ---
    window.gcArticleUpdateMontants = function() {
        const ht = parseFloat(document.getElementById('gcArticlePrixHT')?.value || '0') || 0;
        const taux = parseFloat(document.getElementById('gcArticleTauxTVA')?.value || '20') || 20;
        const tva = Math.round(ht * taux / 100 * 100) / 100;
        const ttc = Math.round((ht + tva) * 100) / 100;
        const h = document.getElementById('gcArticleMontantHT');
        const t = document.getElementById('gcArticleMontantTVA');
        const c = document.getElementById('gcArticleMontantTTC');
        if (h) h.textContent = ht.toFixed(2) + ' €';
        if (t) t.textContent = tva.toFixed(2) + ' €';
        if (c) c.textContent = ttc.toFixed(2) + ' €';
    };

    window.gcOpenModalArticle = function(idx) {
        window._gcArticleEditIdx = idx != null ? idx : null;
        const refEl = document.getElementById('gcArticleRef');
        const isNew = idx == null;
        document.getElementById('gcModalArticleTitle').textContent = isNew ? 'Nouvel article' : 'Modifier l\'article';
        refEl.value = isNew ? gcGenererRefArticle() : '';
        refEl.readOnly = true;
        refEl.setAttribute('readonly', 'readonly');
        refEl.style.background = '#f1f5f9';
        document.getElementById('gcArticleDes').value = '';
        document.getElementById('gcArticlePrixHT').value = '0';
        document.getElementById('gcArticleTauxTVA').value = '20';
        if (!isNew) {
            const data = getDataExercice();
            const a = (data.articles || [])[idx];
            if (a) {
                refEl.value = a.reference || '';
                document.getElementById('gcArticleDes').value = a.designation || '';
                const m = gcArticleGetMontants(a);
                document.getElementById('gcArticlePrixHT').value = String(m.ht);
                document.getElementById('gcArticleTauxTVA').value = String(m.taux);
            }
        }
        gcArticleUpdateMontants();
        gcShowModal('gcModalArticle', true);
    };

    window.gcCloseModalArticle = function() {
        gcShowModal('gcModalArticle', false);
    };

    window.gcSaveArticle = function() {
        const ref = (document.getElementById('gcArticleRef').value || '').trim();
        const des = (document.getElementById('gcArticleDes').value || '').trim();
        const prixHT = parseFloat(document.getElementById('gcArticlePrixHT').value || '0') || 0;
        const tauxTVA = parseFloat(document.getElementById('gcArticleTauxTVA').value || '20') || 20;
        if (!des) { gcNotification('La désignation est obligatoire', 'warning'); return; }
        const m = gcArticleGetMontants({ prixHT, tauxTVA });
        const article = { reference: ref, designation: des, prixHT: m.ht, tauxTVA: m.taux, montantTVA: m.tva, montantTTC: m.ttc };
        const data = getDataExercice();
        data.articles = data.articles || [];
        const idx = window._gcArticleEditIdx;
        if (idx != null) {
            data.articles[idx] = article;
            gcNotification('Article modifié', 'success');
        } else {
            data.articles.push(article);
            gcNotification('Article ajouté', 'success');
        }
        saveDataExercice(data);
        gcCloseModalArticle();
        initGestionCommercialeView();
    };

    window.gcEditArticle = function(idx) {
        gcOpenModalArticle(idx);
    };

    window.gcDeleteArticle = function(idx) {
        const data = getDataExercice();
        const articles = data.articles || [];
        const article = articles[idx];
        if (!article) return;
        if (gcArticleEstUtilise(article.reference)) {
            gcNotification('Cet article est utilisé dans un devis, une facture ou un avoir. Il ne peut pas être supprimé mais peut être mis à jour.', 'warning');
            return;
        }
        (typeof showModalConfirm === 'function' ? showModalConfirm('Supprimer cet article ?', 'Confirmation') : Promise.resolve(confirm('Supprimer ?'))).then(function(ok) {
        if (!ok) return;
        articles.splice(idx, 1);
        saveDataExercice(data);
        gcNotification('Article supprimé', 'success');
        initGestionCommercialeView();
        });
    };

    // --- Devis (modal création) ---
    window._gcDevisLignesTmp = [];

    window.gcOpenModalNouveauDevis = function() {
        const val = gcValiderSocieteEtClient(null);
        if (!val.ok) { gcNotificationAvecLienDonneesIncompletes(val.message); return; }
        const siretClients = getSiretClients();
        if (siretClients.length === 0) { gcNotificationAvecLienDonneesIncompletes('Aucun client disponible : ajoutez au moins un établissement avec SIRET à 14 chiffres dans Siège & établissements (autre unité que le seul siège si celui-ci est déjà l’émetteur).'); return; }
        window._gcDevisLignesTmp = [];
        document.getElementById('gcDevisClient').value = '0';
        gcDevisRenderLignes('gcDevisLignesList', 'gcDevisHT', 'gcDevisTVA', 'gcDevisTTC', true);
        gcShowModal('gcModalNouveauDevis', true);
    };

    window.gcCloseModalNouveauDevis = function() {
        gcShowModal('gcModalNouveauDevis', false);
    };

    window.gcDevisAddLigne = function() {
        const data = getDataExercice();
        const articles = data.articles || [];
        const artOptions = articles.map((a, i) => {
            const m = gcArticleGetMontants(a);
            return { idx: i, ref: a.reference, des: a.designation, prixHT: m.ht, tauxTVA: m.taux, prixTTC: m.ttc };
        });
        const first = artOptions[0];
        window._gcDevisLignesTmp.push({
            articleIdx: artOptions.length ? 0 : -1,
            designation: first ? first.des : '',
            quantite: 1,
            prixUnitaireHT: first ? first.prixHT : 0,
            tauxTVA: first ? first.tauxTVA : 20,
            _artOptions: artOptions
        });
        gcDevisRenderLignes('gcDevisLignesList', 'gcDevisHT', 'gcDevisTVA', 'gcDevisTTC', true);
    };

    function gcDevisRenderLignes(containerId, htId, tvaId, ttcId, isNew) {
        const lignes = window._gcDevisLignesTmp || [];
        const container = document.getElementById(containerId);
        if (!container) return;
        let html = '';
        lignes.forEach((l, i) => {
            const arts = l._artOptions || [];
            const artIdx = l.articleIdx == null || l.articleIdx < 0 ? -1 : l.articleIdx;
            const optLibre = arts.length ? '<option value=""' + (artIdx < 0 ? ' selected' : '') + '>— Libre —</option>' : '';
            const optArts = arts.map((a, j) => '<option value="' + j + '"' + (artIdx === j ? ' selected' : '') + ' data-prixht="' + (a.prixHT || 0) + '" data-taux="' + (a.tauxTVA || 20) + '">' + (a.ref || a.des || '') + ' - ' + (a.des || '') + ' (' + (a.prixTTC || 0).toFixed(2) + ' € TTC)</option>').join('');
            const selectOpts = arts.length ? optLibre + optArts : '<option>— Aucun article —</option>';
            const qty = l.quantite || 1;
            const puHT = l.prixUnitaireHT ?? l.prixUnitaire ?? 0;
            const taux = l.tauxTVA ?? 20;
            const mtHT = qty * puHT;
            const mtTVA = Math.round(mtHT * taux / 100 * 100) / 100;
            const mtTTC = mtHT + mtTVA;
            const escDes = (l.designation || '').replace(/"/g, '&quot;');
            html += '<div class="gc-ligne-row" data-idx="' + i + '">' +
                '<select class="gc-ligne-select form-input" onchange="gcDevisLigneChangeArticle(this, ' + i + ', ' + isNew + ')">' + selectOpts + '</select>' +
                '<input type="text" class="gc-ligne-des form-input" placeholder="Désignation" value="' + escDes + '" onchange="gcDevisLigneUpdate(' + i + ', \'designation\', this.value, ' + isNew + ')">' +
                '<input type="number" class="gc-ligne-qty form-input" min="0" step="1" value="' + qty + '" onchange="gcDevisLigneUpdate(' + i + ', \'quantite\', parseFloat(this.value)||0, ' + isNew + ')">' +
                '<input type="number" class="gc-ligne-pu form-input" min="0" step="0.01" value="' + puHT + '" placeholder="PU HT" onchange="gcDevisLigneUpdate(' + i + ', \'prixUnitaireHT\', parseFloat(this.value)||0, ' + isNew + ')">' +
                '<span class="gc-ligne-taux">' + taux + '%</span>' +
                '<span class="gc-ligne-mt">' + mtTTC.toFixed(2) + ' €</span>' +
                '<button type="button" class="gc-btn gc-btn-sm gc-btn-danger gc-ligne-del" onclick="gcDevisLigneRemove(' + i + ', ' + isNew + ')">✕</button>' +
            '</div>';
        });
        container.innerHTML = html || '<p class="gc-lignes-empty">Aucune ligne. Ajoutez des articles d\'abord.</p>';
        let totalHT = 0, totalTVA = 0;
        lignes.forEach(l => {
            const qty = l.quantite || 1;
            const puHT = l.prixUnitaireHT ?? l.prixUnitaire ?? 0;
            const taux = l.tauxTVA ?? 20;
            totalHT += qty * puHT;
            totalTVA += Math.round(qty * puHT * taux / 100 * 100) / 100;
        });
        const htEl = document.getElementById(htId);
        const tvaEl = document.getElementById(tvaId);
        const ttcEl = document.getElementById(ttcId);
        if (htEl) htEl.textContent = totalHT.toFixed(2) + ' €';
        if (tvaEl) tvaEl.textContent = totalTVA.toFixed(2) + ' €';
        if (ttcEl) ttcEl.textContent = (totalHT + totalTVA).toFixed(2) + ' €';
    }

    window.gcDevisLigneChangeArticle = function(sel, idx, isNew) {
        const opt = sel.options[sel.selectedIndex];
        const prixHT = parseFloat((opt && opt.dataset && opt.dataset.prixht) || '0') || 0;
        const taux = parseFloat((opt && opt.dataset && opt.dataset.taux) || '20') || 20;
        const des = opt ? (opt.text.split(' - ')[1] || opt.text).trim() : '';
        const arr = window._gcDevisLignesTmp || [];
        if (arr[idx]) {
            arr[idx].prixUnitaireHT = prixHT;
            arr[idx].tauxTVA = taux;
            arr[idx].designation = des;
            arr[idx].articleIdx = sel.value === '' ? -1 : (parseInt(sel.value, 10) || -1);
        }
        gcDevisRenderLignes(isNew ? 'gcDevisLignesList' : 'gcEditDevisLignesList', isNew ? 'gcDevisHT' : 'gcEditDevisHT', isNew ? 'gcDevisTVA' : 'gcEditDevisTVA', isNew ? 'gcDevisTTC' : 'gcEditDevisTTC', isNew);
    };

    window.gcDevisLigneUpdate = function(idx, field, value, isNew) {
        const arr = window._gcDevisLignesTmp || [];
        if (arr[idx]) {
            arr[idx][field] = value;
            if (field === 'prixUnitaire') arr[idx].prixUnitaireHT = value;
        }
        gcDevisRenderLignes(isNew ? 'gcDevisLignesList' : 'gcEditDevisLignesList', isNew ? 'gcDevisHT' : 'gcEditDevisHT', isNew ? 'gcDevisTVA' : 'gcEditDevisTVA', isNew ? 'gcDevisTTC' : 'gcEditDevisTTC', isNew);
    };

    window.gcDevisLigneRemove = function(idx, isNew) {
        (window._gcDevisLignesTmp || []).splice(idx, 1);
        gcDevisRenderLignes(isNew ? 'gcDevisLignesList' : 'gcEditDevisLignesList', isNew ? 'gcDevisHT' : 'gcEditDevisHT', isNew ? 'gcDevisTVA' : 'gcEditDevisTVA', isNew ? 'gcDevisTTC' : 'gcEditDevisTTC', isNew);
    };

    window.gcCreateDevisFromModal = function() {
        const sel = document.getElementById('gcDevisClient');
        const clientIdx = parseInt(sel?.value ?? '', 10);
        const siretClients = getSiretClients();
        const client = !isNaN(clientIdx) ? siretClients[clientIdx] : null;
        if (!client) { gcNotification('Sélectionnez un client', 'warning'); return; }
        const val = gcValiderSocieteEtClient(client);
        if (!val.ok) { gcNotificationAvecLienDonneesIncompletes(val.message); return; }
        const data = getDataExercice();
        const articles = data.articles || [];
        const lignes = (window._gcDevisLignesTmp || []).map(l => {
            const artRef = (l.articleIdx >= 0 && articles[l.articleIdx]) ? (articles[l.articleIdx].reference || '') : '';
            return {
                designation: l.designation || '',
                quantite: l.quantite || 1,
                prixUnitaireHT: l.prixUnitaireHT ?? l.prixUnitaire ?? 0,
                tauxTVA: l.tauxTVA ?? 20,
                articleRef: artRef || undefined
            };
        }).filter(l => l.quantite > 0 && (l.prixUnitaireHT ?? l.prixUnitaire) > 0);
        const numeros = getPremiersNumeros();
        const num = 'DEV-' + String(numeros.devis).padStart(4, '0');
        const doc = {
            numero: num,
            emetteurSource: 'Société',
            clientSiret: client.siret,
            clientDenomination: client.denomination,
            statut: 'Brouillon',
            lignes: lignes,
            montantHT: 0, montantTVA: 0, montantTTC: 0,
            dateCreation: new Date().toISOString().split('T')[0]
        };
        gcRecalcMontants(doc);
        data.devis = data.devis || [];
        data.devis.push(doc);
        incNumeros('devis');
        saveDataExercice(data);
        gcNotification('Devis ' + num + ' créé', 'success');
        gcCloseModalNouveauDevis();
        initGestionCommercialeView();
    };

    // --- Édition Devis ---
    window.gcEditDevisLignes = function(idx) {
        window._gcDevisEditIdx = idx;
        const data = getDataExercice();
        const d = (data.devis || [])[idx];
        if (!d) return;
        const articles = data.articles || [];
        const artOptions = articles.map((a, i) => {
            const m = gcArticleGetMontants(a);
            return { idx: i, ref: a.reference, des: a.designation, prixHT: m.ht, tauxTVA: m.taux, prixTTC: m.ttc };
        });
        window._gcDevisLignesTmp = (d.lignes || []).map(l => ({
            designation: l.designation || '',
            quantite: l.quantite || 1,
            prixUnitaireHT: l.prixUnitaireHT ?? l.prixUnitaire ?? 0,
            tauxTVA: l.tauxTVA ?? 20,
            _artOptions: artOptions
        }));
        if (window._gcDevisLignesTmp.length === 0) {
            const first = artOptions[0];
            window._gcDevisLignesTmp.push({ articleIdx: -1, designation: '', quantite: 1, prixUnitaireHT: first ? first.prixHT : 0, tauxTVA: first ? first.tauxTVA : 20, _artOptions: artOptions });
        } else {
            window._gcDevisLignesTmp.forEach(l => { l._artOptions = artOptions; });
        }
        document.getElementById('gcModalEditDevisTitle').textContent = 'Éditer le devis ' + (d.numero || '');
        gcDevisRenderLignes('gcEditDevisLignesList', 'gcEditDevisHT', 'gcEditDevisTVA', 'gcEditDevisTTC', false);
        gcShowModal('gcModalEditDevis', true);
    };

    window.gcEditDevisAddLigne = function() {
        const data = getDataExercice();
        const articles = data.articles || [];
        const artOptions = articles.map((a, i) => {
            const m = gcArticleGetMontants(a);
            return { idx: i, ref: a.reference, des: a.designation, prixHT: m.ht, tauxTVA: m.taux, prixTTC: m.ttc };
        });
        const first = artOptions[0];
        (window._gcDevisLignesTmp || []).push({ articleIdx: artOptions.length ? 0 : -1, designation: first ? first.des : '', quantite: 1, prixUnitaireHT: first ? first.prixHT : 0, tauxTVA: first ? first.tauxTVA : 20, _artOptions: artOptions });
        gcDevisRenderLignes('gcEditDevisLignesList', 'gcEditDevisHT', 'gcEditDevisTVA', 'gcEditDevisTTC', false);
    };

    window.gcCloseModalEditDevis = function() {
        gcShowModal('gcModalEditDevis', false);
    };

    window.gcSaveEditDevis = function() {
        const idx = window._gcDevisEditIdx;
        if (idx == null) return;
        const data = getDataExercice();
        const d = (data.devis || [])[idx];
        if (!d || d.statut !== 'Brouillon') return;
        const articles = data.articles || [];
        d.lignes = (window._gcDevisLignesTmp || []).map(l => {
            const artRef = (l.articleIdx >= 0 && articles[l.articleIdx]) ? (articles[l.articleIdx].reference || '') : '';
            return {
                designation: l.designation || '',
                quantite: l.quantite || 1,
                prixUnitaireHT: l.prixUnitaireHT ?? l.prixUnitaire ?? 0,
                tauxTVA: l.tauxTVA ?? 20,
                articleRef: artRef || undefined
            };
        }).filter(l => l.quantite > 0 && (l.prixUnitaireHT ?? l.prixUnitaire) > 0);
        gcRecalcMontants(d);
        saveDataExercice(data);
        gcNotification('Devis mis à jour', 'success');
        gcCloseModalEditDevis();
        initGestionCommercialeView();
    };

    // --- Devis actions ---
    window.gcTransmettreDevis = function(idx) {
        const data = getDataExercice();
        const d = (data.devis || [])[idx];
        if (d && d.statut === 'Brouillon') { d.statut = 'Transmis'; saveDataExercice(data); gcNotification('Devis transmis', 'success'); initGestionCommercialeView(); }
    };

    window.gcValiderDevis = function(idx) {
        const data = getDataExercice();
        const d = (data.devis || [])[idx];
        if (d && (d.statut === 'Brouillon' || d.statut === 'Transmis')) { d.statut = 'Validé'; saveDataExercice(data); gcNotification('Devis validé', 'success'); initGestionCommercialeView(); }
    };

    window.gcTransformerEnFacture = function(idx) {
        const data = getDataExercice();
        const d = (data.devis || [])[idx];
        if (!d || d.statut !== 'Validé') return;
        const clientInfo = d.clientSiret ? { siret: d.clientSiret, denomination: d.clientDenomination, source: null } : null;
        if (clientInfo) {
            const found = getSiretClients().find(c => String(c.siret || '').replace(/\D/g, '') === String(d.clientSiret || '').replace(/\D/g, ''));
            if (found) { clientInfo.source = found.source; }
        }
        const val = gcValiderSocieteEtClient(clientInfo);
        if (!val.ok) { gcNotification(val.message, 'warning'); return; }
        const num = 'FAC-' + String(getPremiersNumeros().facture).padStart(4, '0');
        data.factures = data.factures || [];
        data.factures.push({
            numero: num,
            emetteurSource: 'Société',
            devisNumero: d.numero,
            clientSiret: d.clientSiret,
            clientDenomination: d.clientDenomination,
            statut: 'Validée',
            lignes: d.lignes || [],
            montantHT: d.montantHT || 0,
            montantTVA: d.montantTVA || 0,
            montantTTC: d.montantTTC || 0,
            dateFacture: new Date().toISOString().split('T')[0]
        });
        incNumeros('facture');
        saveDataExercice(data);
        gcNotification('Facture ' + num + ' créée', 'success');
        initGestionCommercialeView();
    };

    // --- Avoirs ---
    window.gcOpenModalAvoirPartiel = function(idx) {
        window._gcAvoirFactureIdx = idx;
        const data = getDataExercice();
        const f = (data.factures || [])[idx];
        if (!f) return;
        document.getElementById('gcAvoirMontant').value = String(f.montantTTC || 0);
        document.getElementById('gcAvoirMontantMax').textContent = 'Montant max : ' + (f.montantTTC || 0).toFixed(2) + ' €';
        gcShowModal('gcModalAvoirPartiel', true);
    };

    window.gcCloseModalAvoirPartiel = function() {
        gcShowModal('gcModalAvoirPartiel', false);
    };

    window.gcConfirmAvoirPartiel = function() {
        const idx = window._gcAvoirFactureIdx;
        if (idx == null) return;
        const mt = parseFloat(document.getElementById('gcAvoirMontant').value || '0') || 0;
        const data = getDataExercice();
        const f = (data.factures || [])[idx];
        if (!f || f.statut !== 'Validée' || mt <= 0) { gcNotification('Montant invalide', 'warning'); return; }
        const clientInfo = f.clientSiret ? { siret: f.clientSiret, denomination: f.clientDenomination, source: null } : null;
        if (clientInfo) {
            const found = getSiretClients().find(c => String(c.siret || '').replace(/\D/g, '') === String(f.clientSiret || '').replace(/\D/g, ''));
            if (found) { clientInfo.source = found.source; }
        }
        const val = gcValiderSocieteEtClient(clientInfo);
        if (!val.ok) { gcNotification(val.message, 'warning'); return; }
        const num = 'AVO-' + String(getPremiersNumeros().avoir).padStart(4, '0');
        data.avoirs = data.avoirs || [];
        data.avoirs.push({
            numero: num,
            factureNumero: f.numero,
            factureId: idx,
            clientSiret: f.clientSiret,
            clientDenomination: f.clientDenomination,
            type: 'partiel',
            montantTTC: mt,
            dateAvoir: new Date().toISOString().split('T')[0]
        });
        incNumeros('avoir');
        saveDataExercice(data);
        gcNotification('Avoir ' + num + ' créé', 'success');
        gcCloseModalAvoirPartiel();
        initGestionCommercialeView();
    };

    window.gcCreerAvoir = function(idxFacture, type) {
        if (type === 'partiel') { gcOpenModalAvoirPartiel(idxFacture); return; }
        const data = getDataExercice();
        const f = (data.factures || [])[idxFacture];
        if (!f || f.statut !== 'Validée') return;
        const clientInfo = f.clientSiret ? { siret: f.clientSiret, denomination: f.clientDenomination, source: null } : null;
        if (clientInfo) {
            const found = getSiretClients().find(c => String(c.siret || '').replace(/\D/g, '') === String(f.clientSiret || '').replace(/\D/g, ''));
            if (found) { clientInfo.source = found.source; }
        }
        const val = gcValiderSocieteEtClient(clientInfo);
        if (!val.ok) { gcNotification(val.message, 'warning'); return; }
        const num = 'AVO-' + String(getPremiersNumeros().avoir).padStart(4, '0');
        const mt = f.montantTTC || 0;
        data.avoirs = data.avoirs || [];
        data.avoirs.push({
            numero: num,
            emetteurSource: 'Société',
            factureNumero: f.numero,
            factureId: idxFacture,
            clientSiret: f.clientSiret,
            clientDenomination: f.clientDenomination,
            type: 'total',
            montantTTC: mt,
            dateAvoir: new Date().toISOString().split('T')[0]
        });
        incNumeros('avoir');
        saveDataExercice(data);
        gcNotification('Avoir ' + num + ' créé', 'success');
        initGestionCommercialeView();
    };

    // --- Aperçu / Impression / PDF ---
    window.gcApercuDocument = function(type, idx) {
        const w = window.open('', 'gcApercu', 'width=900,height=700,scrollbars=yes');
        if (w) {
            const data = getDataExercice();
            let doc = null;
            if (type === 'devis') doc = (data.devis || [])[idx];
            if (type === 'facture') doc = (data.factures || [])[idx];
            if (type === 'avoir') doc = (data.avoirs || [])[idx];
            const titre = type === 'devis' ? 'Devis' : type === 'facture' ? 'Facture' : 'Avoir';
            const num = doc ? doc.numero || '' : '';
            const client = doc ? (doc.clientDenomination || doc.clientSiret || '') : '';
            const mt = doc ? (doc.montantTTC || 0).toFixed(2) : '0,00';
            let lignes = '';
            if (doc && doc.lignes && doc.lignes.length) {
                lignes = doc.lignes.map(l => {
                    const qty = l.quantite || 0;
                    const puHT = l.prixUnitaireHT ?? l.prixUnitaire ?? 0;
                    const taux = l.tauxTVA ?? 20;
                    const mtHT = qty * puHT;
                    const mtTVA = Math.round(mtHT * taux / 100 * 100) / 100;
                    const mtTTC = mtHT + mtTVA;
                    return '<tr><td>' + esc(l.designation || '') + '</td><td>' + qty + '</td><td>' + puHT.toFixed(2) + ' € HT</td><td>' + taux + '%</td><td>' + mtTTC.toFixed(2) + ' €</td></tr>';
                }).join('');
            } else {
                lignes = '<tr><td colspan="5">—</td></tr>';
            }
            const mHT = doc ? (doc.montantHT || 0).toFixed(2) : '0,00';
            const mTVA = doc ? (doc.montantTVA || 0).toFixed(2) : '0,00';
            const emetteur = getDonneesEmetteur();
            const blocEmetteur = '<p><strong>Émetteur</strong> (source : Société) : ' + esc(emetteur.denomination || emetteur.siret || '—') + (emetteur.siret ? ' — SIRET ' + esc(emetteur.siret) : '') + '</p>';
            w.document.write('<!DOCTYPE html><html><head><meta charset="utf-8"><title>Aperçu ' + esc(titre) + ' ' + esc(num) + '</title><style>body{font-family:system-ui,sans-serif;padding:24px;color:#0f172a}table{width:100%;border-collapse:collapse}th,td{border:1px solid #e2e8f0;padding:8px;text-align:left}.mt{font-weight:700;font-size:1.1em}</style></head><body><h1>' + esc(titre) + ' ' + esc(num) + '</h1>' + blocEmetteur + '<p><strong>Client</strong> : ' + esc(client) + '</p><table><thead><tr><th>Désignation</th><th>Qté</th><th>P.U. HT</th><th>TVA</th><th>Montant TTC</th></tr></thead><tbody>' + lignes + '</tbody></table><p>Montant HT : ' + esc(mHT) + ' € | Montant TVA : ' + esc(mTVA) + ' € | <span class="mt">Total TTC : ' + esc(mt) + ' €</span></p><p><button onclick="window.print()">Imprimer</button></p></body></html>');
        }
    };

    window.gcImprimerDocument = function(type, idx) {
        gcNotification('Ouverture de l\'impression...', 'info');
        gcApercuDocument(type, idx);
    };

    window.gcGenererPDF = function(type, idx) {
        if (typeof window.jspdf !== 'undefined' && window.jspdf.jsPDF) {
            const data = getDataExercice();
            let doc = null;
            if (type === 'devis') doc = (data.devis || [])[idx];
            if (type === 'facture') doc = (data.factures || [])[idx];
            if (type === 'avoir') doc = (data.avoirs || [])[idx];
            const num = doc ? doc.numero || '' : '';
            const emetteur = getDonneesEmetteur();
            const pdf = new jspdf.jsPDF();
            pdf.setFontSize(18);
            pdf.text((type === 'devis' ? 'Devis' : type === 'facture' ? 'Facture' : 'Avoir') + ' ' + num, 20, 20);
            pdf.setFontSize(12);
            pdf.text('Émetteur (Société) : ' + (emetteur.denomination || emetteur.siret || '—'), 20, 28);
            pdf.text('Client : ' + (doc ? (doc.clientDenomination || doc.clientSiret || '') : ''), 20, 36);
            pdf.text('Montant TTC : ' + (doc ? (doc.montantTTC || 0).toFixed(2) : '0,00') + ' €', 20, 44);
            pdf.save('document-' + type + '-' + num + '.pdf');
            gcNotification('PDF généré', 'success');
        } else {
            gcNotification('jsPDF non chargé. Utilisez Imprimer > Enregistrer en PDF.', 'warning');
        }
    };

    // Exposer pour Paramètres
    window.getGestionCommercialePremiersNumeros = getPremiersNumeros;
    window.saveGestionCommercialePremiersNumeros = function(numeros) {
        const { societe, exercice: exo } = getAdminSocieteContexte();
        if (!societe) return;
        const codeExo = exo ? (exo.codeExercice || exo.id || 'default') : 'default';
        try {
            const raw = localStorage.getItem(STORAGE_NUMEROS_KEY);
            const all = raw ? JSON.parse(raw) : {};
            if (!all[codeExo]) all[codeExo] = {};
            if (numeros.devis != null) all[codeExo].devis = numeros.devis;
            if (numeros.facture != null) all[codeExo].facture = numeros.facture;
            if (numeros.avoir != null) all[codeExo].avoir = numeros.avoir;
            localStorage.setItem(STORAGE_NUMEROS_KEY, JSON.stringify(all));
            gcPersistToApiDebounced();
        } catch (e) { console.error(e); }
    };

    console.log('✅ Gestion Commerciale (vue moderne) chargé');
})();
