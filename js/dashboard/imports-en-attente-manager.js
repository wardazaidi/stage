/**
 * ============================================
 * ⏳ IMPORTS EN ATTENTE - Manager robuste et performant
 * ============================================
 * Vue unifiée : Sociétés, Associés, Établissements, Participations, Utilisateurs.
 * - Rendu DOM (pas de gros innerHTML), échappement systématique
 * - Rafraîchissement debounced, états chargement/erreur
 * - Pagination optionnelle pour grandes listes
 * - API centralisée pour confirm/suppress
 */
(function() {
    'use strict';

    const PAGE_SIZE = 50;
    const DEBOUNCE_MS = 80;
    const SECTION_CLASS = 'imports-en-attente-section';

    /** Fond rouge/vert des lignes (écrase les styles de table hérités). */
    function injectImportsPendingRowStyles() {
        if (document.getElementById('imports-pending-row-styles')) return;
        const st = document.createElement('style');
        st.id = 'imports-pending-row-styles';
        st.textContent = [
            '#societesListEnAttente table tbody tr.imports-pending-row-doublon > td,',
            '#associesListEnAttente table tbody tr.imports-pending-row-doublon > td,',
            '#etablissementsListEnAttente table tbody tr.imports-pending-row-doublon > td,',
            '#participationsListEnAttente table tbody tr.imports-pending-row-doublon > td {',
            '  background-color: rgba(220, 38, 38, 0.24) !important;',
            '  border-color: rgba(185, 28, 28, 0.5) !important;',
            '}',
            '#societesListEnAttente table tbody tr.imports-pending-row-ok > td,',
            '#associesListEnAttente table tbody tr.imports-pending-row-ok > td,',
            '#etablissementsListEnAttente table tbody tr.imports-pending-row-ok > td,',
            '#participationsListEnAttente table tbody tr.imports-pending-row-ok > td {',
            '  background-color: rgba(22, 163, 74, 0.2) !important;',
            '  border-color: rgba(21, 128, 61, 0.4) !important;',
            '}',
            'button.imports-pending-btn-disabled:disabled {',
            '  opacity: 0.4 !important;',
            '  cursor: not-allowed !important;',
            '  filter: grayscale(0.25);',
            '  pointer-events: none !important;',
            '}'
        ].join('\n');
        document.head.appendChild(st);
    }

    function escapeHtml(str) {
        if (typeof window.escapeHtml === 'function') return window.escapeHtml(str);
        if (typeof window.ViewHelpers !== 'undefined' && typeof window.ViewHelpers.escapeHtml === 'function') return window.ViewHelpers.escapeHtml(str);
        if (str == null) return '';
        const s = String(str);
        return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }

    function getExerciceJuridique() {
        try {
            const admin = typeof window.currentAdmin !== 'undefined' ? window.currentAdmin : null;
            if (!admin || !admin.societe) return null;
            const ex = admin.societe.getExerciceActif && admin.societe.getExerciceActif();
            return ex && ex.juridique ? ex.juridique : null;
        } catch (e) {
            console.warn('ImportsEnAttente: getExerciceJuridique', e);
            return null;
        }
    }

    function notify(msg, type, duration) {
        if (typeof window.showNotification === 'function') {
            window.showNotification(msg, type || 'info', duration);
        }
    }

    let debounceTimer = null;
    function debouncedRefresh() {
        if (debounceTimer) clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => {
            debounceTimer = null;
            refreshAll();
        }, DEBOUNCE_MS);
    }

    // --- Associés ---
    function getAssociesEnAttente() {
        const j = getExerciceJuridique();
        return (j && j.associesEnAttente) ? j.associesEnAttente.slice() : [];
    }

    function buildAssocieEnAttenteKey(a) {
        if (!a) return '';
        const n = (v) => String(v ?? '').toLowerCase().trim().replace(/\s+/g, ' ');
        const adr = [n(a.adresse), n(a.codePostal), n(a.ville)].filter(Boolean).join(' ');
        return [n(a.nom), n(a.prenom), n(a.dateNaissance), n(a.lieuNaissance), adr].join('|');
    }

    // --- Établissements ---
    function getEtablissementsEnAttente() {
        const j = getExerciceJuridique();
        return (j && j.etablissementsEnAttente) ? j.etablissementsEnAttente.slice() : [];
    }

    function buildEtablissementEnAttenteKey(e) {
        if (!e) return '';
        const n = (v) => String(v ?? '').toLowerCase().trim().replace(/\s+/g, ' ');
        return [n(e.siret), n(e.denomination), n(e.adresse), n(e.ville)].join('|');
    }

    // --- Participations ---
    function getParticipationsEnAttente() {
        const j = getExerciceJuridique();
        return (j && j.participationsEnAttente) ? j.participationsEnAttente.slice() : [];
    }

    function buildParticipationEnAttenteKey(p) {
        if (!p) return '';
        const n = (v) => String(v ?? '').toLowerCase().trim().replace(/\s+/g, ' ');
        return [n(p.siret), n(p.societe || p.denomination), n(p.forme)].join('|');
    }

    // --- Sociétés (administrateur, pas exercice juridique) ---
    function getAdminForSocietes() {
        try {
            if (typeof dataManager !== 'undefined' && dataManager.getCurrentAdministrateur) {
                return dataManager.getCurrentAdministrateur();
            }
        } catch (e) { /* ignore */ }
        try {
            if (typeof window !== 'undefined' && window.dataManager && window.dataManager.getCurrentAdministrateur) {
                return window.dataManager.getCurrentAdministrateur();
            }
        } catch (e2) { /* ignore */ }
        return typeof window !== 'undefined' && window.currentAdmin ? window.currentAdmin : null;
    }

    function normSiret14(v) {
        let d = String(v || '').replace(/\D/g, '');
        if (!d) return '';
        if (d.length < 14) d = d.padStart(14, '0');
        if (d.length > 14) d = d.slice(-14);
        return d;
    }

    function getSocietesEnAttente() {
        const admin = getAdminForSocietes();
        if (!admin || !Array.isArray(admin.societesEnAttente)) return [];
        return admin.societesEnAttente.slice();
    }

    function buildSocieteEnAttenteKey(s) {
        if (!s) return '';
        return normSiret14(s.siret);
    }

    /** Plain object pour clé doublon associé (aligné sur dashboard.getAssociePlain). */
    function associeToPlain(a) {
        if (!a) return {};
        return typeof a.toJSON === 'function' ? a.toJSON() : { ...a };
    }

    /** Même règle que dashboard.getAssocieDoublonKey (fallback si script principal pas encore chargé). */
    function getAssocieDoublonKeyLocal(plain) {
        if (typeof window.getAssocieDoublonKey === 'function') return window.getAssocieDoublonKey(plain);
        if (!plain) return 'i:';
        const email = (plain.email || '').trim().toLowerCase();
        if (email) return 'e:' + email;
        const nom = (plain.nom || '').trim().toLowerCase();
        const prenom = (plain.prenom || '').trim().toLowerCase();
        const dateN = (plain.dateNaissance || '').toString().trim();
        const lieuN = (plain.lieuNaissance || '').trim().toLowerCase();
        const adresseComplete = [(plain.adresse || '').trim().toLowerCase(), (plain.codePostal || '').trim().toLowerCase(), (plain.ville || '').trim().toLowerCase()].join('|');
        if (nom || prenom) return 'n:' + prenom + '|' + nom + '|' + dateN + '|' + lieuN + '|' + adresseComplete;
        return 'i:' + (plain.codeInterne || '');
    }

    /**
     * Doublon associé vs liste déjà enregistrée : même logique que getAssocieDoublonKey (email, identité…).
     * @returns {boolean}
     */
    function isAssocieDoublonAvecExistants(pendingPlain, associesExistants) {
        if (!Array.isArray(associesExistants)) return false;
        const kNew = getAssocieDoublonKeyLocal(pendingPlain);
        return associesExistants.some(function (ex) {
            return getAssocieDoublonKeyLocal(associeToPlain(ex)) === kNew;
        });
    }

    /** Doublon établissement : SIRET normalisé identique, ou même clé métier que buildEtablissementEnAttenteKey. */
    function isEtablissementDoublonAvecExistants(pending, existants) {
        if (!Array.isArray(existants)) return false;
        const s1 = normSiret14(pending && pending.siret);
        if (s1) {
            for (let i = 0; i < existants.length; i++) {
                if (normSiret14(existants[i] && existants[i].siret) === s1) return true;
            }
        }
        const k1 = buildEtablissementEnAttenteKey(pending).toLowerCase();
        if (!k1) return false;
        return existants.some(function (e) {
            return buildEtablissementEnAttenteKey(e).toLowerCase() === k1;
        });
    }

    /** Doublon participation / filiale : même clé que buildParticipationEnAttenteKey. */
    function isParticipationDoublonAvecExistants(pending, existants) {
        if (!Array.isArray(existants)) return false;
        const k1 = buildParticipationEnAttenteKey(pending).toLowerCase();
        if (!k1) return false;
        return existants.some(function (p) {
            return buildParticipationEnAttenteKey(p).toLowerCase() === k1;
        });
    }

    /**
     * Liste des sociétés affichées dans « Ma société » — même source que partout ailleurs :
     * `Administrateur.getSocietes()` (y compris comptes délégués : sociétés du créateur).
     */
    function getSocietesListeMaSociete(admin) {
        if (!admin) return [];
        if (typeof admin.getSocietes === 'function') {
            return admin.getSocietes() || [];
        }
        return Array.isArray(admin.societes) ? admin.societes : [];
    }

    /** Plusieurs lignes en attente partagent la même clé : à traiter en supprimant les doublons, pas par confirmation. */
    function isDoublonIntraFileByKey(pending, liste, keyFn) {
        if (typeof keyFn !== 'function') return false;
        const k = String(keyFn(pending) || '').toLowerCase().trim();
        if (!k) return false;
        let n = 0;
        (liste || []).forEach(function (x) {
            if (String(keyFn(x) || '').toLowerCase().trim() === k) n++;
        });
        return n > 1;
    }

    function isSocieteDoublonIntraFile(pending, liste) {
        return isDoublonIntraFileByKey(pending, liste, buildSocieteEnAttenteKey);
    }

    function isAssocieDoublonIntraFile(pending, liste) {
        return isDoublonIntraFileByKey(pending, liste, buildAssocieEnAttenteKey);
    }

    function isEtablissementDoublonIntraFile(pending, liste) {
        return isDoublonIntraFileByKey(pending, liste, buildEtablissementEnAttenteKey);
    }

    function isParticipationDoublonIntraFile(pending, liste) {
        return isDoublonIntraFileByKey(pending, liste, buildParticipationEnAttenteKey);
    }

    /**
     * Avant confirmation : la ligne en attente a le même SIRET (normalisé) qu’une société déjà dans « Ma société ».
     */
    function isPendingSocieteDoublonMaSociete(pending, admin) {
        if (!admin || !pending) return false;
        const siret14 = normSiret14(pending.siret);
        if (!siret14) return false;
        const listeMaSociete = getSocietesListeMaSociete(admin);
        return listeMaSociete.some(function (s) {
            return s && normSiret14(s.siret) === siret14;
        });
    }

    /**
     * Nombre de lignes « en trop » dans la file (clé répétée : 2 lignes même clé = 1 doublon).
     * @param {function} keyFn - (item) => string
     */
    function countIntraFileDoublons(list, keyFn) {
        if (!list || list.length < 2 || typeof keyFn !== 'function') return 0;
        const m = new Map();
        list.forEach(function (item) {
            const k = String(keyFn(item) || '').toLowerCase().trim();
            if (!k) return;
            m.set(k, (m.get(k) || 0) + 1);
        });
        let extra = 0;
        m.forEach(function (n) {
            if (n > 1) extra += n - 1;
        });
        return extra;
    }

    /** Bannière rouge sous la description si des doublons sont détectés. */
    function createDoublonsImportsBanner(lines) {
        if (!lines || lines.length === 0) return null;
        const wrap = document.createElement('div');
        wrap.className = 'imports-pending-doublons-banner';
        wrap.setAttribute('role', 'alert');
        wrap.style.cssText = 'padding: 12px 14px; margin: 0 0 12px; background: rgba(239, 68, 68, 0.09); border: 1px solid rgba(239, 68, 68, 0.4); border-radius: 12px;';
        const title = document.createElement('strong');
        title.style.cssText = 'font-size: 14px; color: #b91c1c; display: block;';
        title.textContent = 'Doublons détectés';
        wrap.appendChild(title);
        lines.forEach(function (line) {
            const p = document.createElement('p');
            p.style.cssText = 'margin: 6px 0 0; font-size: 13px; color: var(--text-secondary, #64748b); line-height: 1.45;';
            p.textContent = line;
            wrap.appendChild(p);
        });
        return wrap;
    }

    function getDoublonLinesSocietes(list) {
        const lines = [];
        const intra = countIntraFileDoublons(list, buildSocieteEnAttenteKey);
        if (intra > 0) {
            lines.push(intra + ' ligne(s) en doublon dans cette file (même SIRET). Supprimez les entrées inutiles avant confirmation.');
        }
        const admin = getAdminForSocietes();
        const listeMaSociete = getSocietesListeMaSociete(admin);
        let conflict = 0;
        list.forEach(function (s) {
            if (isPendingSocieteDoublonMaSociete(s, admin)) conflict++;
        });
        if (conflict > 0) {
            lines.push(
                'Comparaison avec « Ma société » : ' + conflict + ' ligne(s) ont un SIRET déjà enregistré. La confirmation est désactivée (aucune mise à jour de la fiche). Supprimez la ligne ou corrigez le SIRET.'
            );
        }
        return lines;
    }

    function getDoublonLinesAssocies(list) {
        const lines = [];
        const j = getExerciceJuridique();
        if (!j) return lines;
        const counts = new Map();
        list.forEach(function (a) {
            const k = getAssocieDoublonKeyLocal(a);
            counts.set(k, (counts.get(k) || 0) + 1);
        });
        let intra = 0;
        counts.forEach(function (n) {
            if (n > 1) intra += n - 1;
        });
        if (intra > 0) {
            lines.push(intra + ' ligne(s) en doublon dans cette file (même email ou même identité).');
        }
        const existants = j.associes || [];
        let conflict = 0;
        list.forEach(function (a) {
            if (isAssocieDoublonAvecExistants(a, existants)) conflict++;
        });
        if (conflict > 0) {
            lines.push(conflict + ' ligne(s) correspondent déjà à un associé de la liste principale : la confirmation ne les ajoutera pas en double.');
        }
        return lines;
    }

    function getDoublonLinesEtablissements(list) {
        const lines = [];
        const j = getExerciceJuridique();
        if (!j) return lines;
        const intra = countIntraFileDoublons(list, buildEtablissementEnAttenteKey);
        if (intra > 0) {
            lines.push(intra + ' ligne(s) en doublon dans cette file (même SIRET / fiche).');
        }
        const existants = j.etablissementsSecondaires || [];
        let conflict = 0;
        list.forEach(function (e) {
            if (isEtablissementDoublonAvecExistants(e, existants)) conflict++;
        });
        if (conflict > 0) {
            lines.push(conflict + ' ligne(s) existent déjà dans les établissements : la confirmation ne les ajoutera pas en double.');
        }
        return lines;
    }

    function getDoublonLinesParticipations(list) {
        const lines = [];
        const j = getExerciceJuridique();
        if (!j) return lines;
        const intra = countIntraFileDoublons(list, buildParticipationEnAttenteKey);
        if (intra > 0) {
            lines.push(intra + ' ligne(s) en doublon dans cette file (même SIRET / société / forme).');
        }
        const existants = j.participations || [];
        let conflict = 0;
        list.forEach(function (p) {
            if (isParticipationDoublonAvecExistants(p, existants)) conflict++;
        });
        if (conflict > 0) {
            lines.push(conflict + ' ligne(s) existent déjà dans les participations : la confirmation ne les ajoutera pas en double.');
        }
        return lines;
    }

    // --- Utilisateurs (délègue au global si défini) ---
    function getUtilisateursEnAttenteIdentifiants() {
        if (typeof window.getUtilisateursEnAttenteIdentifiants === 'function') {
            return window.getUtilisateursEnAttenteIdentifiants() || [];
        }
        return [];
    }

    function createEmptyBlock(config) {
        const wrap = document.createElement('div');
        wrap.className = 'imports-pending-empty';
        wrap.setAttribute('role', 'status');
        wrap.style.cssText = 'padding: 20px; background: linear-gradient(135deg, rgba(245, 158, 11, 0.08) 0%, rgba(217, 119, 6, 0.08) 100%); border-radius: 16px; border: 1px solid rgba(245, 158, 11, 0.25); margin-bottom: 24px;';
        const title = document.createElement('div');
        title.style.cssText = 'display: flex; align-items: center; gap: 10px; margin-bottom: 8px;';
        title.innerHTML = '<span style="font-size: 24px;">⏳</span><h4 style="margin: 0; font-size: 16px; font-weight: 600; color: var(--text-primary);">' + escapeHtml(config.title) + '</h4>';
        wrap.appendChild(title);
        const p1 = document.createElement('p');
        p1.style.cssText = 'margin: 0; font-size: 14px; color: var(--text-secondary);';
        p1.textContent = config.emptyLine1 || 'Aucun élément en attente.';
        wrap.appendChild(p1);
        if (config.emptyLine2) {
            const p2 = document.createElement('p');
            p2.style.cssText = 'margin: 8px 0 0; font-size: 13px; color: var(--text-secondary);';
            p2.textContent = config.emptyLine2;
            wrap.appendChild(p2);
        }
        return wrap;
    }

    function createToolbar(containerId, cbClass, onSelectAll, onSelectNone, onConfirm, onDeleteSelected, onDeleteAll, confirmLabel, deleteLabel) {
        const bar = document.createElement('div');
        bar.style.cssText = 'margin-bottom: 12px; display: flex; gap: 8px; flex-wrap: wrap; align-items: center;';
        const addBtn = (label, onClick, primary, danger) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = primary ? 'btn btn-primary btn-sm' : 'btn btn-outline btn-sm';
            b.textContent = label;
            b.style.cssText = danger ? 'border-color: #ef4444; color: #ef4444;' : (primary ? 'padding: 8px 16px; font-weight: 600;' : 'padding: 6px 12px;');
            b.addEventListener('click', onClick);
            bar.appendChild(b);
        };
        addBtn('✓ Tout cocher', () => {
            document.querySelectorAll('#' + containerId + ' input.' + cbClass).forEach(cb => { cb.checked = true; });
        });
        addBtn('✗ Tout décocher', () => {
            document.querySelectorAll('#' + containerId + ' input.' + cbClass).forEach(cb => { cb.checked = false; });
        });
        addBtn(confirmLabel || '✓ Confirmer les sélectionnés', onConfirm, true);
        addBtn('🗑️ Supprimer les sélectionnés', onDeleteSelected, false, true);
        addBtn('🗑️ Tout supprimer', onDeleteAll, false, true);
        return bar;
    }

    var tableCellStyle = 'padding: 10px 12px; border: 1px solid #94a3b8; font-size: 13px; vertical-align: middle;';
    var tableThStyle = 'padding: 12px 14px; border: 1px solid #94a3b8; background: #e2e8f0; font-weight: 600; font-size: 13px; text-align: left;';

    function createListItem(config) {
        const tr = document.createElement('tr');
        const isDoublon = config.isDoublon === true;
        const confirmRowDisabled = config.confirmRowDisabled === true;
        const tdStyle = tableCellStyle;
        tr.classList.add(isDoublon ? 'imports-pending-row-doublon' : 'imports-pending-row-ok');
        tr.setAttribute('data-imports-pending-row', isDoublon ? 'doublon' : 'ok');
        if (confirmRowDisabled) tr.setAttribute('data-imports-confirm-blocked', '1');
        tr.title = confirmRowDisabled
            ? 'Doublon dans la file : supprimez les lignes en trop avant de confirmer.'
            : (isDoublon ? 'Doublon détecté (liste Ma société ou liste principale) — vous pouvez confirmer pour mettre à jour.' : 'Pas de doublon détecté pour cette ligne.');
        const keyEnc = encodeURIComponent(config.key);
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.className = config.cbClass;
        cb.value = keyEnc;
        cb.setAttribute('aria-label', 'Sélectionner ' + escapeHtml(config.title));
        cb.style.cssText = 'width: 18px; height: 18px; accent-color: var(--primary-color);';
        const tdCb = document.createElement('td');
        tdCb.style.cssText = tdStyle + ' text-align: center; width: 44px;';
        tdCb.appendChild(cb);
        tr.appendChild(tdCb);
        const tdNum = document.createElement('td');
        tdNum.style.cssText = tdStyle + ' font-weight: 600; color: var(--text-secondary); width: 40px;';
        tdNum.textContent = config.index + '.';
        tr.appendChild(tdNum);
        const tdContent = document.createElement('td');
        tdContent.style.cssText = tdStyle;
        const strong = document.createElement('strong');
        strong.style.fontSize = '15px';
        strong.textContent = config.title;
        tdContent.appendChild(strong);
        if (config.subtitle) {
            const sub = document.createElement('span');
            sub.style.cssText = 'font-size: 13px; color: var(--text-secondary); display: block; margin-top: 4px;';
            sub.textContent = config.subtitle;
            tdContent.appendChild(sub);
        }
        if (config.extra) {
            const ext = document.createElement('span');
            ext.style.cssText = 'font-size: 12px; color: var(--text-secondary); display: block; margin-top: 2px;';
            ext.textContent = config.extra;
            tdContent.appendChild(ext);
        }
        tr.appendChild(tdContent);
        const tdBtn = document.createElement('td');
        tdBtn.style.cssText = tdStyle;
        const btnConfirm = document.createElement('button');
        btnConfirm.type = 'button';
        btnConfirm.className = 'btn btn-primary btn-sm';
        btnConfirm.textContent = '✓ Confirmer';
        btnConfirm.dataset.key = keyEnc;
        btnConfirm.style.cssText = 'padding: 8px 16px;';
        if (confirmRowDisabled) {
            btnConfirm.disabled = true;
            btnConfirm.setAttribute('aria-disabled', 'true');
            btnConfirm.classList.add('imports-pending-btn-disabled');
            btnConfirm.title = 'Doublon : action impossible sur cette ligne tant que le doublon n’est pas résolu.';
        }
        btnConfirm.addEventListener('click', function (ev) {
            if (confirmRowDisabled) {
                ev.preventDefault();
                ev.stopPropagation();
                return;
            }
            config.onConfirmOne(keyEnc);
        });
        tdBtn.appendChild(btnConfirm);
        tr.appendChild(tdBtn);
        return tr;
    }

    function renderListSection(options) {
        const { containerId, cbClass, list, keyBuilder, getTitle, getSubtitle, getExtra, onConfirmOne, onConfirmSelected, onDeleteSelected, onDeleteAll, emptyConfig, confirmLabel, requireJuridique, getDoublonLines, isRowDoublon, isRowConfirmDisabled } = options;
        const needJ = requireJuridique !== false;
        const container = document.getElementById(containerId);
        if (!container) return;
        container.style.display = 'block';
        container.innerHTML = '';
        if (!list || list.length === 0) {
            container.appendChild(createEmptyBlock(emptyConfig));
            return;
        }
        injectImportsPendingRowStyles();
        if (needJ) {
            const j = getExerciceJuridique();
            if (!j) {
                const err = document.createElement('div');
                err.setAttribute('role', 'alert');
                err.style.cssText = 'padding: 16px; background: rgba(239,68,68,0.08); border: 1px solid rgba(239,68,68,0.3); border-radius: 12px; color: #b91c1c;';
                err.textContent = 'Données indisponibles. Vérifiez votre société et exercice.';
                container.appendChild(err);
                return;
            }
        }
        const card = document.createElement('div');
        card.style.cssText = 'padding: 20px; background: linear-gradient(135deg, rgba(245, 158, 11, 0.08) 0%, rgba(217, 119, 6, 0.08) 100%); border-radius: 16px; border: 1px solid rgba(245, 158, 11, 0.25); margin-bottom: 24px;';
        const header = document.createElement('div');
        header.style.cssText = 'display: flex; align-items: center; gap: 10px; margin-bottom: 16px;';
        header.innerHTML = '<span style="font-size: 24px;">⏳</span><h4 style="margin: 0; font-size: 16px; font-weight: 600; color: var(--text-primary);">En attente de confirmation (Import Excel)</h4>';
        card.appendChild(header);
        const desc = document.createElement('p');
        desc.style.cssText = 'margin: 0 0 12px; font-size: 13px; color: var(--text-secondary);';
        desc.textContent = emptyConfig.descriptionWithItems || 'Confirmez les éléments sélectionnés pour les ajouter à la liste.';
        card.appendChild(desc);
        const doublonLines = typeof getDoublonLines === 'function' ? getDoublonLines(list) : [];
        const doublonBanner = createDoublonsImportsBanner(Array.isArray(doublonLines) ? doublonLines.filter(Boolean) : []);
        if (doublonBanner) card.appendChild(doublonBanner);
        const toolbar = createToolbar(containerId, cbClass,
            () => container.querySelectorAll('input.' + cbClass).forEach(cb => { cb.checked = true; }),
            () => container.querySelectorAll('input.' + cbClass).forEach(cb => { cb.checked = false; }),
            onConfirmSelected,
            onDeleteSelected,
            onDeleteAll,
            confirmLabel
        );
        card.appendChild(toolbar);
        const tableWrap = document.createElement('div');
        tableWrap.style.cssText = 'overflow-x: auto; border: 2px solid #64748b; border-radius: 12px;';
        const table = document.createElement('table');
        table.style.cssText = 'width: 100%; border-collapse: collapse; font-size: 13px;';
        const thead = document.createElement('thead');
        thead.innerHTML = '<tr><th style="' + tableThStyle + ' text-align: center; width: 44px;"></th><th style="' + tableThStyle + ' width: 40px;">N°</th><th style="' + tableThStyle + '">Libellé / Détails</th><th style="' + tableThStyle + '">Actions</th></tr>';
        table.appendChild(thead);
        const tbody = document.createElement('tbody');
        const total = list.length;
        const pageSize = Math.min(PAGE_SIZE, total);
        const rowIsDup = typeof isRowDoublon === 'function' ? isRowDoublon : function () { return false; };
        /** Sociétés : fournir isRowConfirmDisabled (intra-file seulement). Autres sections : défaut = toute ligne en doublon. */
        const rowConfirmDis = typeof isRowConfirmDisabled === 'function'
            ? isRowConfirmDisabled
            : rowIsDup;
        for (let i = 0; i < pageSize; i++) {
            const item = list[i];
            const key = keyBuilder(item) || String(i);
            tbody.appendChild(createListItem({
                key,
                index: i + 1,
                cbClass,
                title: getTitle(item),
                subtitle: getSubtitle(item),
                extra: getExtra(item),
                onConfirmOne,
                isDoublon: rowIsDup(item),
                confirmRowDisabled: rowConfirmDis(item)
            }));
        }
        table.appendChild(tbody);
        tableWrap.appendChild(table);
        card.appendChild(tableWrap);
        if (total > PAGE_SIZE) {
            const moreWrap = document.createElement('div');
            moreWrap.style.cssText = 'margin-top: 12px; text-align: center;';
            const moreBtn = document.createElement('button');
            moreBtn.type = 'button';
            moreBtn.className = 'btn btn-outline btn-sm';
            moreBtn.textContent = 'Afficher les ' + (total - PAGE_SIZE) + ' suivants';
            moreBtn.addEventListener('click', () => {
                for (let i = pageSize; i < total; i++) {
                    const item = list[i];
                    const key = keyBuilder(item) || String(i);
                    tbody.appendChild(createListItem({
                        key,
                        index: i + 1,
                        cbClass,
                        title: getTitle(item),
                        subtitle: getSubtitle(item),
                        extra: getExtra(item),
                        onConfirmOne,
                        isDoublon: rowIsDup(item),
                        confirmRowDisabled: rowConfirmDis(item)
                    }));
                }
                moreWrap.remove();
            });
            moreWrap.appendChild(moreBtn);
            card.appendChild(moreWrap);
        }
        container.appendChild(card);
    }

    /**
     * Harmonise une société créée depuis l’import avec le reste de l’app (modules, liens, Dossier permanent).
     * SIRET 14 chiffres, paramètres, clients, exercice actif, champs juridiques de l’exercice.
     */
    /** YYYY-MM-DD : date d’import Excel (file d’attente) si présente, sinon jour de la confirmation. */
    function finalizeSocieteImporteePourModules(societe, importDate) {
        if (!societe) return;
        const s14 = normSiret14(societe.siret);
        if (s14) societe.siret = s14;
        societe.raisonSociale = (societe.raisonSociale || '').toString().trim().toUpperCase();
        if (!societe.parametres || typeof societe.parametres !== 'object') {
            societe.parametres = { gestionSalaries: 'Non', etablissementsSecondaires: 'Non', filialesParticipations: 'Non' };
        } else {
            societe.parametres = Object.assign({
                gestionSalaries: 'Non',
                etablissementsSecondaires: 'Non',
                filialesParticipations: 'Non'
            }, societe.parametres);
        }
        if (!Array.isArray(societe.clients)) societe.clients = [];
        if (!Array.isArray(societe.exercices)) societe.exercices = [];
        if (societe.exercices.length > 0 && !societe.exerciceActifId) {
            societe.exerciceActifId = societe.exercices[0].id;
        }
        var _now = new Date();
        var todayYmd = _now.getFullYear() + '-' + String(_now.getMonth() + 1).padStart(2, '0') + '-' + String(_now.getDate()).padStart(2, '0');
        // Utiliser la date d’import (depuis localStorage) si disponible et valide, sinon la date du jour
        var creationYmd = (importDate && /^\d{4}-\d{2}-\d{2}$/.test(importDate)) ? importDate : todayYmd;
        societe.exercices.forEach(function (ex) {
            if (!ex || !ex.juridique) return;
            if (societe.raisonSociale && !ex.juridique.raisonSociale) ex.juridique.raisonSociale = societe.raisonSociale;
            if (s14 && !ex.juridique.siret) ex.juridique.siret = s14;
            // Préserver la dateCreation si elle est déjà renseignée ; sinon utiliser la date d’import (localStorage)
            if (!ex.juridique.dateCreation) ex.juridique.dateCreation = creationYmd;
        });
    }

    function applyPendingSocieteToExistingOrNew(admin, pending) {
        const siret14 = normSiret14(pending.siret);
        const raisonSociale = (pending.raisonSociale || '').toString().trim().toUpperCase();
        const dateDebut = pending.dateDebut || '';
        const dateFin = pending.dateFin || '';
        const hasDates = !!dateDebut && !!dateFin;
        const listeMaSociete = getSocietesListeMaSociete(admin);
        const existing = listeMaSociete.find(function (s) { return s && normSiret14(s.siret) === siret14; });

        /** SIRET déjà dans Ma société : pas de fusion / mise à jour depuis l’import en attente. */
        if (existing) {
            return false;
        }

        if (typeof Societe === 'undefined' || typeof Exercice === 'undefined') {
            notify('Classes Societe/Exercice indisponibles.', 'error');
            return false;
        }
        const societe = new Societe(raisonSociale, siret14);
        if (typeof societe.ajouterExercice === 'function') {
            if (hasDates) societe.ajouterExercice(new Exercice(dateDebut, dateFin));
            else {
                const year = new Date().getFullYear();
                societe.ajouterExercice(new Exercice(year + '-01-01', year + '-12-31'));
            }
        } else {
            societe.exercices = societe.exercices || [];
            societe.exerciceActifId = societe.exerciceActifId || null;
            if (hasDates) {
                const ex = new Exercice(dateDebut, dateFin);
                societe.exercices.push(ex);
                societe.exerciceActifId = ex.id;
            }
        }
        finalizeSocieteImporteePourModules(societe, pending.dateImport);
        const ok = typeof admin.addSociete === 'function' ? admin.addSociete(societe, pending.dateImport) : false;
        if (!ok) {
            notify('Impossible d’ajouter la société (compte ou doublon).', 'warning');
            return false;
        }
        return true;
    }

    // --- Actions Sociétés ---
    function societesConfirmOne(keyEnc) {
        const key = decodeURIComponent(keyEnc || '').trim().toLowerCase();
        if (!key) return;
        const admin = getAdminForSocietes();
        if (!admin || admin.createdBy) {
            notify('Action indisponible pour ce compte.', 'warning');
            return;
        }
        const liste = admin.societesEnAttente || [];
        const idx = liste.findIndex(function (elt) { return buildSocieteEnAttenteKey(elt).toLowerCase() === key; });
        if (idx === -1) {
            notify('Société introuvable dans la file d’attente.', 'warning');
            return;
        }
        const pending = liste[idx];
        if (isSocieteDoublonIntraFile(pending, liste)) {
            notify('Doublon dans la file : plusieurs lignes avec le même SIRET. Supprimez les lignes en trop avant de confirmer.', 'warning');
            return;
        }
        if (isPendingSocieteDoublonMaSociete(pending, admin)) {
            notify('Ce SIRET existe déjà dans Ma société : aucune mise à jour de la fiche, confirmation impossible. Supprimez cette ligne ou corrigez le SIRET.', 'warning');
            return;
        }
        const toKeep = liste.filter(function (_, i) { return i !== idx; });
        if (!applyPendingSocieteToExistingOrNew(admin, pending)) return;
        admin.societesEnAttente = toKeep;
        if (window.dataManager && window.dataManager.saveToLocalStorage) window.dataManager.saveToLocalStorage();
        if (typeof window !== 'undefined') window.currentAdmin = admin;
        refreshSection('societes');
        if (typeof window.initMaSocieteView === 'function') window.initMaSocieteView();
        if (typeof window.updateSidebarSociete === 'function') window.updateSidebarSociete();
        if (typeof window.updateSocieteNavigatorBar === 'function') window.updateSocieteNavigatorBar();
        notify('Société confirmée et enregistrée dans Ma société.', 'success');
    }

    function societesConfirmSelected() {
        const container = document.getElementById('societesListEnAttente');
        if (!container) return;
        const checked = container.querySelectorAll('input.societes-enattente-cb:checked');
        const keys = [...new Set(Array.from(checked).map(cb => decodeURIComponent(cb.value || '')).filter(Boolean))].map(function (k) { return k.trim().toLowerCase(); });
        if (keys.length === 0) {
            notify('Aucune société sélectionnée.', 'warning');
            return;
        }
        const admin = getAdminForSocietes();
        if (!admin || admin.createdBy) {
            notify('Action indisponible pour ce compte.', 'warning');
            return;
        }
        const keysSet = new Set(keys);
        const liste = admin.societesEnAttente || [];
        const nextPending = [];
        let okCount = 0;
        let skipIntra = 0;
        let skipMaSociete = 0;
        liste.forEach(function (u) {
            const k = buildSocieteEnAttenteKey(u).toLowerCase();
            if (!keysSet.has(k)) { nextPending.push(u); return; }
            if (isSocieteDoublonIntraFile(u, liste)) {
                nextPending.push(u);
                skipIntra++;
                return;
            }
            if (isPendingSocieteDoublonMaSociete(u, admin)) {
                nextPending.push(u);
                skipMaSociete++;
                return;
            }
            if (applyPendingSocieteToExistingOrNew(admin, u)) okCount++;
            else nextPending.push(u);
        });
        admin.societesEnAttente = nextPending;
        if (window.dataManager && window.dataManager.saveToLocalStorage) window.dataManager.saveToLocalStorage();
        if (typeof window !== 'undefined') window.currentAdmin = admin;
        refreshSection('societes');
        if (typeof window.initMaSocieteView === 'function') window.initMaSocieteView();
        if (typeof window.updateSidebarSociete === 'function') window.updateSidebarSociete();
        if (typeof window.updateSocieteNavigatorBar === 'function') window.updateSocieteNavigatorBar();
        let msgFin = '';
        if (okCount === 0 && skipIntra === 0 && skipMaSociete === 0) msgFin = 'Aucune société traitée.';
        else if (okCount === 0) msgFin = 'Aucune société ajoutée.';
        else msgFin = okCount + ' société(s) ajoutée(s) à Ma société.';
        if (skipIntra > 0) {
            notify(skipIntra + ' ligne(s) en doublon dans la file (même SIRET) : non confirmées. Supprimez les lignes en trop.', 'warning', 7000);
        }
        if (skipMaSociete > 0) {
            notify(skipMaSociete + ' ligne(s) avec un SIRET déjà dans Ma société : non confirmées, aucune mise à jour des fiches.', 'warning', 7000);
        }
        if (okCount > 0) notify(msgFin, 'success');
        else if (skipIntra === 0 && skipMaSociete === 0) notify(msgFin, 'info');
    }

    function societesDeleteSelected() {
        const container = document.getElementById('societesListEnAttente');
        if (!container) return;
        const checked = container.querySelectorAll('input.societes-enattente-cb:checked');
        const keys = [...new Set(Array.from(checked).map(cb => decodeURIComponent(cb.value || '')).filter(Boolean))].map(function (k) { return k.trim().toLowerCase(); });
        if (keys.length === 0) { notify('Aucune société sélectionnée.', 'warning'); return; }
        (typeof showModalConfirm === 'function' ? showModalConfirm('Supprimer les ' + keys.length + ' société(s) sélectionnée(s) ?', 'Confirmation') : Promise.resolve(confirm('Supprimer ?'))).then(function (ok) {
            if (!ok) return;
            const admin = getAdminForSocietes();
            if (!admin) return;
            const keysSet = new Set(keys);
            admin.societesEnAttente = (admin.societesEnAttente || []).filter(function (u) { return !keysSet.has(buildSocieteEnAttenteKey(u).toLowerCase()); });
            if (window.dataManager && window.dataManager.saveToLocalStorage) window.dataManager.saveToLocalStorage();
            refreshSection('societes');
            notify(keys.length + ' société(s) supprimée(s).', 'success');
        });
    }

    function societesDeleteAll() {
        const pending = getSocietesEnAttente();
        if (pending.length === 0) { notify('Aucune société en attente à supprimer.', 'info'); return; }
        (typeof showModalConfirm === 'function' ? showModalConfirm('Supprimer les ' + pending.length + ' société(s) en attente ? Cette action est irréversible.', 'Confirmation') : Promise.resolve(confirm('Supprimer ?'))).then(function (ok) {
            if (!ok) return;
            const admin = getAdminForSocietes();
            if (!admin) return;
            admin.societesEnAttente = [];
            if (window.dataManager && window.dataManager.saveToLocalStorage) window.dataManager.saveToLocalStorage();
            refreshSection('societes');
            notify(pending.length + ' société(s) supprimée(s).', 'success');
        });
    }

    // --- Actions Associés ---
    function associesConfirmOne(keyEnc) {
        const key = decodeURIComponent(keyEnc || '').trim().toLowerCase();
        if (!key) return;
        const j = getExerciceJuridique();
        if (!j) return;
        const liste = j.associesEnAttente || [];
        const idx = liste.findIndex(elt => buildAssocieEnAttenteKey(elt).toLowerCase() === key);
        if (idx === -1) {
            notify('Associé introuvable.', 'warning');
            return;
        }
        const toAdd = liste[idx];
        if (isAssocieDoublonIntraFile(toAdd, liste)) {
            notify('Doublon dans la file : plusieurs lignes avec les mêmes informations. Supprimez les doublons avant de confirmer.', 'warning');
            return;
        }
        const existing = j.associes || [];
        if (isAssocieDoublonAvecExistants(toAdd, existing)) {
            notify('Cet associé est déjà présent dans la liste (doublon détecté : même email ou même identité).', 'warning');
            return;
        }
        const toKeep = liste.filter((_, i) => i !== idx);
        const AssocieClass = typeof window.Associe !== 'undefined' ? window.Associe : null;
        const associeObj = AssocieClass ? new AssocieClass(
            toAdd.titre || '', toAdd.nom || '', toAdd.prenom || '', toAdd.email || '', toAdd.telephone || '',
            toAdd.nombreParts || 0, toAdd.montantParts || 0, toAdd.adresse || '', toAdd.codePostal || '', toAdd.ville || '',
            toAdd.dateEntree || '', toAdd.dateSortie || '', toAdd.etatCivil || '', toAdd.utiliseVehicule || '', toAdd.typeVehicule || '',
            toAdd.marqueVehicule || '', toAdd.modeleVehicule || '', toAdd.immatriculationVehicule || '', toAdd.energieVehicule || '',
            toAdd.dateAchatVehicule || '', toAdd.kilometrageVehicule || 0, toAdd.proprietaireVehicule || '', toAdd.usageProPourcent || 0, toAdd.puissanceFiscaleCV || 0,
            toAdd.dateNaissance || '', toAdd.lieuNaissance || '', toAdd.nationalite || '', toAdd.typePieceIdentite || '', toAdd.numeroPieceIdentite || '',
            toAdd.expirationPieceIdentite || '', toAdd.regimeMatrimonial || '', toAdd.conjointNom || '', toAdd.conjointPrenom || '',
            toAdd.pourcentageCapital || 0, toAdd.pourcentageDroitsVote || 0, toAdd.valeurTotaleParts || 0
        ) : { ...toAdd };
        if (associeObj.id === undefined) associeObj.id = 'associe_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
        existing.push(associeObj);
        j.associes = existing;
        j.nombreAssocies = existing.length;
        j.associesEnAttente = toKeep;
        j.nombreAssociesEnAttente = toKeep.length;
        if (typeof window.dataManager !== 'undefined' && window.dataManager.saveToLocalStorage) window.dataManager.saveToLocalStorage();
        refreshSection('associes');
        if (typeof window.initAssociesView === 'function') window.initAssociesView();
        notify('Associé confirmé et ajouté à la liste.', 'success');
    }

    function associesConfirmSelected() {
        const container = document.getElementById('associesListEnAttente');
        if (!container) return;
        const checked = container.querySelectorAll('input.associes-enattente-cb:checked');
        const keys = [...new Set(Array.from(checked).map(cb => decodeURIComponent(cb.value || '')).filter(Boolean))].map(k => k.trim().toLowerCase());
        if (keys.length === 0) {
            notify('Aucun associé sélectionné. Cochez les associés à confirmer.', 'warning');
            return;
        }
        const j = getExerciceJuridique();
        if (!j) return;
        const keysSet = new Set(keys);
        const toAdd = [];
        const toKeep = (j.associesEnAttente || []).filter(u => {
            const key = buildAssocieEnAttenteKey(u).toLowerCase();
            if (keysSet.has(key)) { toAdd.push(u); return false; }
            return true;
        });
        const existing = j.associes || [];
        const AssocieClass = typeof window.Associe !== 'undefined' ? window.Associe : null;
        let skippedDup = 0;
        toAdd.forEach(a => {
            if (isAssocieDoublonAvecExistants(a, existing)) {
                skippedDup++;
                return;
            }
            const associeObj = AssocieClass ? new AssocieClass(
                a.titre || '', a.nom || '', a.prenom || '', a.email || '', a.telephone || '',
                a.nombreParts || 0, a.montantParts || 0, a.adresse || '', a.codePostal || '', a.ville || '',
                a.dateEntree || '', a.dateSortie || '', a.etatCivil || '', a.utiliseVehicule || '', a.typeVehicule || '',
                a.marqueVehicule || '', a.modeleVehicule || '', a.immatriculationVehicule || '', a.energieVehicule || '',
                a.dateAchatVehicule || '', a.kilometrageVehicule || 0, a.proprietaireVehicule || '', a.usageProPourcent || 0, a.puissanceFiscaleCV || 0,
                a.dateNaissance || '', a.lieuNaissance || '', a.nationalite || '', a.typePieceIdentite || '', a.numeroPieceIdentite || '',
                a.expirationPieceIdentite || '', a.regimeMatrimonial || '', a.conjointNom || '', a.conjointPrenom || '',
                a.pourcentageCapital || 0, a.pourcentageDroitsVote || 0, a.valeurTotaleParts || 0
            ) : { ...a };
            if (associeObj.id === undefined) associeObj.id = 'associe_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
            existing.push(associeObj);
        });
        const added = toAdd.length - skippedDup;
        j.associes = existing;
        j.nombreAssocies = existing.length;
        j.associesEnAttente = toKeep;
        j.nombreAssociesEnAttente = toKeep.length;
        if (window.dataManager && window.dataManager.saveToLocalStorage) window.dataManager.saveToLocalStorage();
        refreshSection('associes');
        if (typeof window.initAssociesView === 'function') window.initAssociesView();
        if (added > 0) {
            notify(added + ' associé(s) confirmé(s) et ajouté(s).' + (skippedDup > 0 ? ' ' + skippedDup + ' ignoré(s) (doublon avec la liste existante).' : ''), skippedDup > 0 ? 'warning' : 'success');
        } else {
            notify('Aucun associé ajouté : tous les éléments sélectionnés sont des doublons de la liste existante.', 'warning');
        }
    }

    function associesDeleteSelected() {
        const container = document.getElementById('associesListEnAttente');
        if (!container) return;
        const checked = container.querySelectorAll('input.associes-enattente-cb:checked');
        const keys = [...new Set(Array.from(checked).map(cb => decodeURIComponent(cb.value || '')).filter(Boolean))].map(k => k.trim().toLowerCase());
        if (keys.length === 0) {
            notify('Aucun associé sélectionné.', 'warning');
            return;
        }
        (typeof showModalConfirm === 'function' ? showModalConfirm('Supprimer les ' + keys.length + ' associé(s) sélectionné(s) ?', 'Confirmation') : Promise.resolve(confirm('Supprimer ?'))).then(function(ok) {
        if (!ok) return;
        const j = getExerciceJuridique();
        if (!j) return;
        const keysSet = new Set(keys);
        j.associesEnAttente = (j.associesEnAttente || []).filter(u => !keysSet.has(buildAssocieEnAttenteKey(u).toLowerCase()));
        j.nombreAssociesEnAttente = (j.associesEnAttente || []).length;
        if (window.dataManager && window.dataManager.saveToLocalStorage) window.dataManager.saveToLocalStorage();
        refreshSection('associes');
        notify(keys.length + ' associé(s) supprimé(s).', 'success');
        });
    }

    function associesDeleteAll() {
        const pending = getAssociesEnAttente();
        if (pending.length === 0) { notify('Aucun associé en attente à supprimer.', 'info'); return; }
        (typeof showModalConfirm === 'function' ? showModalConfirm('Supprimer les ' + pending.length + ' associé(s) en attente ? Cette action est irréversible.', 'Confirmation') : Promise.resolve(confirm('Supprimer ?'))).then(function(ok) {
        if (!ok) return;
        const j = getExerciceJuridique();
        if (!j) return;
        j.associesEnAttente = [];
        j.nombreAssociesEnAttente = 0;
        if (window.dataManager && window.dataManager.saveToLocalStorage) window.dataManager.saveToLocalStorage();
        refreshSection('associes');
        notify(pending.length + ' associé(s) supprimé(s).', 'success');
        });
    }

    // --- Actions Établissements ---
    function etablissementsConfirmOne(keyEnc) {
        const key = decodeURIComponent(keyEnc || '').trim().toLowerCase();
        if (!key) return;
        const j = getExerciceJuridique();
        if (!j) return;
        const liste = j.etablissementsEnAttente || [];
        const idx = liste.findIndex(elt => buildEtablissementEnAttenteKey(elt).toLowerCase() === key);
        if (idx === -1) { notify('Établissement introuvable.', 'warning'); return; }
        const toAdd = liste[idx];
        if (isEtablissementDoublonIntraFile(toAdd, liste)) {
            notify('Doublon dans la file : plusieurs lignes identiques. Supprimez les doublons avant de confirmer.', 'warning');
            return;
        }
        const existing = j.etablissementsSecondaires || [];
        if (isEtablissementDoublonAvecExistants(toAdd, existing)) {
            notify('Cet établissement est déjà présent dans la liste (même SIRET ou même fiche).', 'warning');
            return;
        }
        const toKeep = liste.filter((_, i) => i !== idx);
        existing.push({ ...toAdd });
        j.etablissementsSecondaires = existing;
        j.nombreEtablissements = Math.max(j.nombreEtablissements || 0, existing.length);
        j.etablissementsEnAttente = toKeep;
        j.nombreEtablissementsEnAttente = toKeep.length;
        if (window.dataManager && window.dataManager.saveToLocalStorage) window.dataManager.saveToLocalStorage();
        refreshSection('etablissements');
        if (typeof window.initEtablissementsView === 'function') window.initEtablissementsView();
        notify('Établissement confirmé et ajouté à la liste.', 'success');
    }

    function etablissementsConfirmSelected() {
        const container = document.getElementById('etablissementsListEnAttente');
        if (!container) return;
        const checked = container.querySelectorAll('input.etablissements-enattente-cb:checked');
        const keys = [...new Set(Array.from(checked).map(cb => decodeURIComponent(cb.value || '')).filter(Boolean))].map(k => k.trim().toLowerCase());
        if (keys.length === 0) { notify('Aucun établissement sélectionné.', 'warning'); return; }
        const j = getExerciceJuridique();
        if (!j) return;
        const keysSet = new Set(keys);
        const listeOrigE = (j.etablissementsEnAttente || []).slice();
        const toAdd = [];
        const toKeep = listeOrigE.filter(u => {
            const key = buildEtablissementEnAttenteKey(u).toLowerCase();
            if (keysSet.has(key)) { toAdd.push(u); return false; }
            return true;
        });
        const existing = j.etablissementsSecondaires || [];
        let skippedDup = 0;
        const notAddedBackE = [];
        toAdd.forEach(e => {
            if (isEtablissementDoublonIntraFile(e, listeOrigE)) {
                notAddedBackE.push(e);
                return;
            }
            if (isEtablissementDoublonAvecExistants(e, existing)) {
                notAddedBackE.push(e);
                skippedDup++;
                return;
            }
            existing.push({ ...e });
        });
        const added = toAdd.length - notAddedBackE.length;
        j.etablissementsSecondaires = existing;
        j.nombreEtablissements = Math.max(j.nombreEtablissements || 0, existing.length);
        j.etablissementsEnAttente = toKeep.concat(notAddedBackE);
        j.nombreEtablissementsEnAttente = toKeep.length;
        if (window.dataManager && window.dataManager.saveToLocalStorage) window.dataManager.saveToLocalStorage();
        refreshSection('etablissements');
        if (typeof window.initEtablissementsView === 'function') window.initEtablissementsView();
        if (added > 0) {
            notify(added + ' établissement(s) confirmé(s) et ajouté(s).' + (skippedDup > 0 ? ' ' + skippedDup + ' ignoré(s) (doublon).' : ''), skippedDup > 0 ? 'warning' : 'success');
        } else {
            notify('Aucun établissement ajouté : tous les éléments sélectionnés sont déjà en liste.', 'warning');
        }
    }

    function etablissementsDeleteSelected() {
        const container = document.getElementById('etablissementsListEnAttente');
        if (!container) return;
        const checked = container.querySelectorAll('input.etablissements-enattente-cb:checked');
        const keys = [...new Set(Array.from(checked).map(cb => decodeURIComponent(cb.value || '')).filter(Boolean))].map(k => k.trim().toLowerCase());
        if (keys.length === 0) { notify('Aucun établissement sélectionné.', 'warning'); return; }
        (typeof showModalConfirm === 'function' ? showModalConfirm('Supprimer les ' + keys.length + ' établissement(s) sélectionné(s) ?', 'Confirmation') : Promise.resolve(confirm('Supprimer ?'))).then(function(ok) {
        if (!ok) return;
        const j = getExerciceJuridique();
        if (!j) return;
        const keysSet = new Set(keys);
        j.etablissementsEnAttente = (j.etablissementsEnAttente || []).filter(u => !keysSet.has(buildEtablissementEnAttenteKey(u).toLowerCase()));
        j.nombreEtablissementsEnAttente = (j.etablissementsEnAttente || []).length;
        if (window.dataManager && window.dataManager.saveToLocalStorage) window.dataManager.saveToLocalStorage();
        refreshSection('etablissements');
        notify(keys.length + ' établissement(s) supprimé(s).', 'success');
        });
    }

    function etablissementsDeleteAll() {
        const pending = getEtablissementsEnAttente();
        if (pending.length === 0) { notify('Aucun établissement en attente à supprimer.', 'info'); return; }
        (typeof showModalConfirm === 'function' ? showModalConfirm('Supprimer les ' + pending.length + ' établissement(s) en attente ? Cette action est irréversible.', 'Confirmation') : Promise.resolve(confirm('Supprimer ?'))).then(function(ok) {
        if (!ok) return;
        const j = getExerciceJuridique();
        if (!j) return;
        j.etablissementsEnAttente = [];
        j.nombreEtablissementsEnAttente = 0;
        if (window.dataManager && window.dataManager.saveToLocalStorage) window.dataManager.saveToLocalStorage();
        refreshSection('etablissements');
        notify(pending.length + ' établissement(s) supprimé(s).', 'success');
        });
    }

    // --- Actions Participations ---
    function participationsConfirmOne(keyEnc) {
        const key = decodeURIComponent(keyEnc || '').trim().toLowerCase();
        if (!key) return;
        const j = getExerciceJuridique();
        if (!j) return;
        const liste = j.participationsEnAttente || [];
        const idx = liste.findIndex(elt => buildParticipationEnAttenteKey(elt).toLowerCase() === key);
        if (idx === -1) { notify('Participation introuvable.', 'warning'); return; }
        const toAdd = liste[idx];
        if (isParticipationDoublonIntraFile(toAdd, liste)) {
            notify('Doublon dans la file : plusieurs lignes identiques. Supprimez les doublons avant de confirmer.', 'warning');
            return;
        }
        const existing = j.participations || [];
        if (isParticipationDoublonAvecExistants(toAdd, existing)) {
            notify('Cette participation est déjà présente dans la liste (même SIRET / société).', 'warning');
            return;
        }
        const toKeep = liste.filter((_, i) => i !== idx);
        existing.push({ ...toAdd });
        j.participations = existing;
        j.nombreParticipations = Math.max(j.nombreParticipations || 0, existing.length);
        j.participationsEnAttente = toKeep;
        j.nombreParticipationsEnAttente = toKeep.length;
        if (window.dataManager && window.dataManager.saveToLocalStorage) window.dataManager.saveToLocalStorage();
        refreshSection('participations');
        if (typeof window.initParticipationsView === 'function') window.initParticipationsView();
        notify('Participation confirmée et ajoutée à la liste.', 'success');
    }

    function participationsConfirmSelected() {
        const container = document.getElementById('participationsListEnAttente');
        if (!container) return;
        const checked = container.querySelectorAll('input.participations-enattente-cb:checked');
        const keys = [...new Set(Array.from(checked).map(cb => decodeURIComponent(cb.value || '')).filter(Boolean))].map(k => k.trim().toLowerCase());
        if (keys.length === 0) { notify('Aucune participation sélectionnée.', 'warning'); return; }
        const j = getExerciceJuridique();
        if (!j) return;
        const keysSet = new Set(keys);
        const listeOrigP = (j.participationsEnAttente || []).slice();
        const toAdd = [];
        const toKeep = listeOrigP.filter(u => {
            const key = buildParticipationEnAttenteKey(u).toLowerCase();
            if (keysSet.has(key)) { toAdd.push(u); return false; }
            return true;
        });
        const existing = j.participations || [];
        let skippedDup = 0;
        const notAddedBackP = [];
        toAdd.forEach(e => {
            if (isParticipationDoublonIntraFile(e, listeOrigP)) {
                notAddedBackP.push(e);
                return;
            }
            if (isParticipationDoublonAvecExistants(e, existing)) {
                notAddedBackP.push(e);
                skippedDup++;
                return;
            }
            existing.push({ ...e });
        });
        const added = toAdd.length - notAddedBackP.length;
        j.participations = existing;
        j.nombreParticipations = Math.max(j.nombreParticipations || 0, existing.length);
        j.participationsEnAttente = toKeep.concat(notAddedBackP);
        j.nombreParticipationsEnAttente = toKeep.length;
        if (window.dataManager && window.dataManager.saveToLocalStorage) window.dataManager.saveToLocalStorage();
        refreshSection('participations');
        if (typeof window.initParticipationsView === 'function') window.initParticipationsView();
        if (added > 0) {
            notify(added + ' participation(s) confirmée(s) et ajoutée(s).' + (skippedDup > 0 ? ' ' + skippedDup + ' ignorée(s) (doublon).' : ''), skippedDup > 0 ? 'warning' : 'success');
        } else {
            notify('Aucune participation ajoutée : tous les éléments sélectionnés sont déjà en liste.', 'warning');
        }
    }

    function participationsDeleteSelected() {
        const container = document.getElementById('participationsListEnAttente');
        if (!container) return;
        const checked = container.querySelectorAll('input.participations-enattente-cb:checked');
        const keys = [...new Set(Array.from(checked).map(cb => decodeURIComponent(cb.value || '')).filter(Boolean))].map(k => k.trim().toLowerCase());
        if (keys.length === 0) { notify('Aucune participation sélectionnée.', 'warning'); return; }
        (typeof showModalConfirm === 'function' ? showModalConfirm('Supprimer les ' + keys.length + ' participation(s) sélectionnée(s) ?', 'Confirmation') : Promise.resolve(confirm('Supprimer ?'))).then(function(ok) {
        if (!ok) return;
        const j = getExerciceJuridique();
        if (!j) return;
        const keysSet = new Set(keys);
        j.participationsEnAttente = (j.participationsEnAttente || []).filter(u => !keysSet.has(buildParticipationEnAttenteKey(u).toLowerCase()));
        j.nombreParticipationsEnAttente = (j.participationsEnAttente || []).length;
        if (window.dataManager && window.dataManager.saveToLocalStorage) window.dataManager.saveToLocalStorage();
        refreshSection('participations');
        notify(keys.length + ' participation(s) supprimée(s).', 'success');
        });
    }

    function participationsDeleteAll() {
        const pending = getParticipationsEnAttente();
        if (pending.length === 0) { notify('Aucune participation en attente à supprimer.', 'info'); return; }
        (typeof showModalConfirm === 'function' ? showModalConfirm('Supprimer les ' + pending.length + ' participation(s) en attente ? Cette action est irréversible.', 'Confirmation') : Promise.resolve(confirm('Supprimer ?'))).then(function(ok) {
        if (!ok) return;
        const j = getExerciceJuridique();
        if (!j) return;
        j.participationsEnAttente = [];
        j.nombreParticipationsEnAttente = 0;
        if (window.dataManager && window.dataManager.saveToLocalStorage) window.dataManager.saveToLocalStorage();
        refreshSection('participations');
        notify(pending.length + ' participation(s) supprimée(s).', 'success');
        });
    }

    function refreshSection(type) {
        try {
            if (type === 'societes') {
                const list = getSocietesEnAttente();
                const adminSocietes = getAdminForSocietes();
                const siretKeyCounts = new Map();
                list.forEach(function (s) {
                    const k = (buildSocieteEnAttenteKey(s) || '').toLowerCase().trim();
                    if (k) siretKeyCounts.set(k, (siretKeyCounts.get(k) || 0) + 1);
                });
                renderListSection({
                    containerId: 'societesListEnAttente',
                    cbClass: 'societes-enattente-cb',
                    list,
                    keyBuilder: buildSocieteEnAttenteKey,
                    getTitle: (s) => (s.raisonSociale || '—').trim(),
                    getSubtitle: (s) => [s.siret ? 'SIRET: ' + normSiret14(s.siret) : '', (s.dateDebut && s.dateFin) ? 'Exercice ' + s.dateDebut + ' → ' + s.dateFin : ''].filter(Boolean).join(' • '),
                    getExtra: function (s) {
                        if (isSocieteDoublonIntraFile(s, list)) {
                            return '⚠️ Même SIRET que d’autres lignes : supprimez les doublons dans la file avant de confirmer.';
                        }
                        if (adminSocietes && isPendingSocieteDoublonMaSociete(s, adminSocietes)) {
                            return '⚠️ SIRET déjà présent dans Ma société — confirmation désactivée (aucune mise à jour). Supprimez la ligne ou corrigez le SIRET.';
                        }
                        return '';
                    },
                    isRowDoublon: function (s) {
                        const k = (buildSocieteEnAttenteKey(s) || '').toLowerCase().trim();
                        const intra = k && (siretKeyCounts.get(k) || 0) > 1;
                        return intra || !!(adminSocietes && isPendingSocieteDoublonMaSociete(s, adminSocietes));
                    },
                    isRowConfirmDisabled: function (s) {
                        return isSocieteDoublonIntraFile(s, list) || !!(adminSocietes && isPendingSocieteDoublonMaSociete(s, adminSocietes));
                    },
                    onConfirmOne: societesConfirmOne,
                    onConfirmSelected: societesConfirmSelected,
                    onDeleteSelected: societesDeleteSelected,
                    onDeleteAll: societesDeleteAll,
                    requireJuridique: false,
                    emptyConfig: {
                        title: 'Sociétés en attente',
                        emptyLine1: 'Aucune société en attente.',
                        emptyLine2: 'Les sociétés importées via Excel (Import → modèle Sociétés) apparaîtront ici pour confirmation.',
                        descriptionWithItems: 'Comparaison avec « Ma société » (SIRET). Vert = nouvelle société à créer. Rouge = doublon : même SIRET plusieurs fois dans la file, ou SIRET déjà dans Ma société — dans ces cas le bouton Confirmer est désactivé (aucune mise à jour des fiches existantes).'
                    },
                    getDoublonLines: getDoublonLinesSocietes
                });
            } else if (type === 'associes') {
                const list = getAssociesEnAttente();
                const jAss = getExerciceJuridique();
                const existantsAss = jAss && jAss.associes ? jAss.associes : [];
                const assocKeyCounts = new Map();
                list.forEach(function (a) {
                    const k = getAssocieDoublonKeyLocal(a);
                    assocKeyCounts.set(k, (assocKeyCounts.get(k) || 0) + 1);
                });
                renderListSection({
                    containerId: 'associesListEnAttente',
                    cbClass: 'associes-enattente-cb',
                    list,
                    keyBuilder: buildAssocieEnAttenteKey,
                    getTitle: (a) => ((a.prenom || '') + ' ' + (a.nom || '')).trim() || (a.email || '—'),
                    getSubtitle: (a) => [a.email ? a.email : '', (a.nombreParts || a.montantParts) ? (a.nombreParts || '') + ' part(s)' : ''].filter(Boolean).join(' • '),
                    getExtra: (a) => (a.telephone || '').trim() ? '📞 ' + (a.telephone || '').trim() : '',
                    isRowDoublon: function (a) {
                        const k = getAssocieDoublonKeyLocal(a);
                        const intra = (assocKeyCounts.get(k) || 0) > 1;
                        return intra || isAssocieDoublonAvecExistants(a, existantsAss);
                    },
                    onConfirmOne: associesConfirmOne,
                    onConfirmSelected: associesConfirmSelected,
                    onDeleteSelected: associesDeleteSelected,
                    onDeleteAll: associesDeleteAll,
                    emptyConfig: {
                        title: 'Associés en attente',
                        emptyLine1: 'Aucun associé en attente.',
                        emptyLine2: 'Les associés importés via Excel (Import → onglet Associés) apparaîtront ici pour confirmation.',
                        descriptionWithItems: 'Ces associés ont été importés (ex. Import Excel) et n\'ont pas encore été confirmés. Confirmez les sélectionnés pour les ajouter à la liste des associés. Fond vert = pas de doublon, fond rouge = doublon (file ou liste principale).'
                    },
                    getDoublonLines: getDoublonLinesAssocies
                });
            } else if (type === 'etablissements') {
                const list = getEtablissementsEnAttente();
                const jEtab = getExerciceJuridique();
                const existantsEtab = jEtab && jEtab.etablissementsSecondaires ? jEtab.etablissementsSecondaires : [];
                const etabKeyCounts = new Map();
                list.forEach(function (e) {
                    const k = (buildEtablissementEnAttenteKey(e) || '').toLowerCase().trim();
                    if (k) etabKeyCounts.set(k, (etabKeyCounts.get(k) || 0) + 1);
                });
                renderListSection({
                    containerId: 'etablissementsListEnAttente',
                    cbClass: 'etablissements-enattente-cb',
                    list,
                    keyBuilder: buildEtablissementEnAttenteKey,
                    getTitle: (e) => (e.denomination || '—').trim(),
                    getSubtitle: (e) => [e.siret ? 'SIRET: ' + e.siret : '', e.ville || ''].filter(Boolean).join(' • '),
                    getExtra: (e) => (e.telephone || '').trim() ? '📞 ' + (e.telephone || '').trim() : '',
                    isRowDoublon: function (e) {
                        const k = (buildEtablissementEnAttenteKey(e) || '').toLowerCase().trim();
                        const intra = k && (etabKeyCounts.get(k) || 0) > 1;
                        return intra || isEtablissementDoublonAvecExistants(e, existantsEtab);
                    },
                    onConfirmOne: etablissementsConfirmOne,
                    onConfirmSelected: etablissementsConfirmSelected,
                    onDeleteSelected: etablissementsDeleteSelected,
                    onDeleteAll: etablissementsDeleteAll,
                    emptyConfig: {
                        title: 'Établissements en attente',
                        emptyLine1: 'Aucun établissement en attente.',
                        emptyLine2: 'Les établissements importés via Excel (Import → onglet Établissements) apparaîtront ici.',
                        descriptionWithItems: 'Ces établissements ont été importés (ex. Import Excel) et n\'ont pas encore été confirmés. Fond vert = pas de doublon, fond rouge = doublon.'
                    },
                    getDoublonLines: getDoublonLinesEtablissements
                });
            } else if (type === 'participations') {
                const list = getParticipationsEnAttente();
                const jPart = getExerciceJuridique();
                const existantsPart = jPart && jPart.participations ? jPart.participations : [];
                const partKeyCounts = new Map();
                list.forEach(function (p) {
                    const k = (buildParticipationEnAttenteKey(p) || '').toLowerCase().trim();
                    if (k) partKeyCounts.set(k, (partKeyCounts.get(k) || 0) + 1);
                });
                renderListSection({
                    containerId: 'participationsListEnAttente',
                    cbClass: 'participations-enattente-cb',
                    list,
                    keyBuilder: buildParticipationEnAttenteKey,
                    getTitle: (p) => (p.societe || p.denomination || '—').trim(),
                    getSubtitle: (p) => [p.siret ? 'SIRET: ' + p.siret : '', p.pourcentageCapital ? p.pourcentageCapital + '% capital' : ''].filter(Boolean).join(' • '),
                    getExtra: (p) => (p.forme || '').trim() ? '📋 ' + (p.forme || '').trim() : '',
                    isRowDoublon: function (p) {
                        const k = (buildParticipationEnAttenteKey(p) || '').toLowerCase().trim();
                        const intra = k && (partKeyCounts.get(k) || 0) > 1;
                        return intra || isParticipationDoublonAvecExistants(p, existantsPart);
                    },
                    onConfirmOne: participationsConfirmOne,
                    onConfirmSelected: participationsConfirmSelected,
                    onDeleteSelected: participationsDeleteSelected,
                    onDeleteAll: participationsDeleteAll,
                    emptyConfig: {
                        title: 'Filiales & Participations en attente',
                        emptyLine1: 'Aucune participation en attente.',
                        emptyLine2: 'Les filiales et participations importées via Excel (Import → onglet Filiales & Participations) apparaîtront ici.',
                        descriptionWithItems: 'Ces filiales/participations ont été importées (ex. Import Excel) et n\'ont pas encore été confirmées. Fond vert = pas de doublon, fond rouge = doublon.'
                    },
                    getDoublonLines: getDoublonLinesParticipations
                });
            } else if (type === 'utilisateurs') {
                if (typeof window.refreshUtilisateursEnAttenteVue === 'function') {
                    const admin = window.currentAdmin;
                    const isAdmin = admin && (admin.isSuperAdmin && admin.isSuperAdmin() || admin.isAdmin && admin.isAdmin());
                    window.refreshUtilisateursEnAttenteVue(isAdmin);
                }
            }
        } catch (err) {
            console.error('ImportsEnAttente refreshSection', type, err);
        }
        refreshBadge();
    }

    function refreshAll() {
        refreshSection('societes');
        refreshSection('associes');
        refreshSection('etablissements');
        refreshSection('participations');
        refreshSection('utilisateurs');
    }

    function refreshBadge() {
        const badge = document.getElementById('importsEnAttenteBadge');
        if (!badge) return;
        let total = 0;
        total += (getAssociesEnAttente() || []).length;
        total += (getEtablissementsEnAttente() || []).length;
        total += (getParticipationsEnAttente() || []).length;
        total += (getUtilisateursEnAttenteIdentifiants() || []).length;
        if (total > 0) {
            badge.textContent = total;
            badge.style.display = '';
        } else {
            badge.style.display = 'none';
        }
    }

    function initView() {
        const view = document.getElementById('importsEnAttenteView');
        if (!view) {
            refreshAll();
            return;
        }
        // Harmonisation Phase 2 : si pas encore de layout unifié (hero + toolbar + footer), l'injecter
        if (!view.querySelector('.view-hero-system') && typeof window.ViewLayout !== 'undefined' && window.ViewLayout.injectViewLayout) {
            const existingContent = view.innerHTML;
            window.ViewLayout.injectViewLayout(view, 'importsEnAttente', existingContent);
        } else if (!view.querySelector('.modern-view-header') && typeof window.addModernHeaderToView === 'function') {
            window.addModernHeaderToView('importsEnAttenteView', 'importsEnAttente');
        }
        refreshAll();
    }

    // Export global
    window.getSocietesEnAttente = getSocietesEnAttente;
    window.getAssociesEnAttente = getAssociesEnAttente;
    window.getEtablissementsEnAttente = getEtablissementsEnAttente;
    window.getParticipationsEnAttente = getParticipationsEnAttente;
    window.buildAssocieEnAttenteKey = buildAssocieEnAttenteKey;
    window.buildEtablissementEnAttenteKey = buildEtablissementEnAttenteKey;
    window.buildParticipationEnAttenteKey = buildParticipationEnAttenteKey;
    window.buildSocieteEnAttenteKey = buildSocieteEnAttenteKey;
    window.refreshSocietesEnAttenteList = function() { refreshSection('societes'); };
    window.refreshAssociesEnAttenteList = function() { refreshSection('associes'); };
    window.refreshEtablissementsEnAttenteList = function() { refreshSection('etablissements'); };
    window.refreshParticipationsEnAttenteList = function() { refreshSection('participations'); };
    window.refreshImportsEnAttenteBadge = refreshBadge;
    window.refreshAllImportsEnAttente = refreshAll;
    window.debouncedRefreshImportsEnAttente = debouncedRefresh;
    window.initImportsEnAttenteView = initView;
    window.associesEnAttenteConfirmerUn = function(keyEnc) { associesConfirmOne(keyEnc); };
    window.associesEnAttenteConfirmerSelectionnes = associesConfirmSelected;
    window.associesEnAttenteSupprimerSelectionnes = associesDeleteSelected;
    window.associesEnAttenteSupprimerTous = associesDeleteAll;
    window.etablissementsEnAttenteConfirmerUn = function(keyEnc) { etablissementsConfirmOne(keyEnc); };
    window.etablissementsEnAttenteConfirmerSelectionnes = etablissementsConfirmSelected;
    window.etablissementsEnAttenteSupprimerSelectionnes = etablissementsDeleteSelected;
    window.etablissementsEnAttenteSupprimerTous = etablissementsDeleteAll;
    window.participationsEnAttenteConfirmerUn = function(keyEnc) { participationsConfirmOne(keyEnc); };
    window.participationsEnAttenteConfirmerSelectionnes = participationsConfirmSelected;
    window.participationsEnAttenteSupprimerSelectionnes = participationsDeleteSelected;
    window.participationsEnAttenteSupprimerTous = participationsDeleteAll;
    window.societesEnAttenteConfirmerUn = function(keyEnc) { societesConfirmOne(keyEnc); };
    window.societesEnAttenteConfirmerSelectionnes = societesConfirmSelected;
    window.societesEnAttenteSupprimerSelectionnes = societesDeleteSelected;
    window.societesEnAttenteSupprimerTous = societesDeleteAll;
})();
