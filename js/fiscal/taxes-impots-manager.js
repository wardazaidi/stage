/**
 * ============================================
 * 💰 TAXES ET IMPÔTS - Échéances paramétrables par SIRET
 * FISCAL, SOCIAL, JURIDIQUE — lié au Calendrier Fiscal
 * Chaque SIRET a ses propres éléments personnalisables, tout figure dans le même Calendrier
 * ============================================
 */

(function() {
    'use strict';

    const STORAGE_KEY = 'taxesImpotsEcheances';

    const DEFAULTS = [
        { id: 'is', label: 'Impôt sur les sociétés (IS)', category: 'fiscal', day: 15, month: 4, periodicite: 'annuel' },
        { id: 'tva', label: 'Déclaration TVA', category: 'fiscal', day: 24, month: 4, periodicite: 'annuel' },
        { id: 'cfe', label: 'Cotisation foncière des entreprises (CFE)', category: 'fiscal', day: 15, month: 12, periodicite: 'annuel' },
        { id: 'cvae', label: 'CVAE - Déclaration annuelle', category: 'fiscal', day: 30, month: 4, periodicite: 'annuel' },
        { id: 'taxe-salarial', label: 'Taxe sur les salaires', category: 'fiscal', day: 15, month: 2, periodicite: 'annuel' },
        { id: 'if', label: 'Imposition forfaitaire annuelle', category: 'fiscal', day: 15, month: 12, periodicite: 'annuel' },
        { id: 'urssaf-mensuel', label: 'URSSAF - Échéance mensuelle', category: 'social', day: 15, month: 1, periodicite: 'mensuel' },
        { id: 'dsn', label: 'Déclaration sociale nominative (DSN)', category: 'social', day: 5, month: 1, periodicite: 'mensuel' },
        { id: 'cotisation-retraite', label: 'Cotisations retraite complémentaire', category: 'social', day: 15, month: 1, periodicite: 'mensuel' },
        { id: 'taxe-apprentissage', label: 'Taxe apprentissage / Formation pro', category: 'social', day: 28, month: 2, periodicite: 'annuel' },
        { id: 'participation-formation', label: 'Participation formation continue', category: 'social', day: 1, month: 3, periodicite: 'annuel' },
        { id: 'ago', label: 'Assemblée générale ordinaire (AGO)', category: 'juridique', day: 30, month: 6, periodicite: 'annuel' },
        { id: 'depot-comptes', label: 'Dépôt des comptes au greffe', category: 'juridique', day: 30, month: 6, periodicite: 'annuel' },
        { id: 'bilan-societe', label: 'Bilan société - Dépôt RCS', category: 'juridique', day: 31, month: 12, periodicite: 'annuel' },
        { id: 'renouvellement-mandat', label: 'Renouvellement mandats (gérance, etc.)', category: 'juridique', day: 31, month: 12, periodicite: 'annuel' },
    ];

    function loadAll() {
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (raw) {
                const parsed = JSON.parse(raw);
                if (Array.isArray(parsed) && parsed.length > 0) {
                    return { default: parsed };
                }
                if (parsed && typeof parsed === 'object' && parsed.bySiret) {
                    return parsed.bySiret;
                }
            }
        } catch (e) {
            console.warn('Taxes et Impôts: erreur lecture', e);
        }
        return {};
    }

    function saveAll(bySiret) {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify({ bySiret: bySiret }));
            if (typeof window.onTaxesImpotsChanged === 'function') {
                window.onTaxesImpotsChanged(bySiret);
            }
        } catch (e) {
            console.warn('Taxes et Impôts: erreur sauvegarde', e);
        }
    }

    function normSiret(siret) {
        const n = (siret || '').replace(/\D/g, '');
        return n && n.length === 14 ? n : (siret || 'default');
    }

    function loadItems(siret) {
        const key = normSiret(siret);
        const all = loadAll();
        const items = all[key];
        return Array.isArray(items) && items.length > 0 ? [...items] : [...DEFAULTS];
    }

    function saveItems(siret, items) {
        const key = normSiret(siret);
        const all = loadAll();
        all[key] = items;
        saveAll(all);
        return items;
    }

    function addItem(opts) {
        const siret = normSiret(opts.siret);
        const items = loadItems(siret);
        const id = 'custom-' + Date.now();
        const newItem = {
            id: id,
            label: opts.label || 'Nouvelle échéance',
            category: opts.category || 'fiscal',
            day: Math.min(31, Math.max(1, parseInt(opts.day, 10) || 15)),
            month: Math.min(12, Math.max(1, parseInt(opts.month, 10) || 1)),
            periodicite: ['mensuel', 'trimestriel', 'semestriel', 'annuel'].includes(opts.periodicite) ? opts.periodicite : 'annuel'
        };
        items.push(newItem);
        saveItems(siret, items);
        return newItem;
    }

    function removeItem(itemId, siret) {
        if (!itemId || !String(itemId).startsWith('custom-')) return false;
        const key = normSiret(siret);
        const items = loadItems(siret).filter(i => i.id !== itemId);
        const all = loadAll();
        all[key] = items;
        saveAll(all);
        return true;
    }

    function getDeadlinesForItem(item, startDate, endDate, siretLabel, siret) {
        const deadlines = [];
        const startYear = startDate.getFullYear();
        const endYear = endDate.getFullYear();
        const day = Math.min(31, Math.max(1, parseInt(item.day, 10) || 15));
        const month = Math.min(12, Math.max(1, parseInt(item.month, 10) || 1)) - 1;
        const labelSuffix = siretLabel ? ` (${siretLabel})` : '';

        function push(d, lbl, typ) {
            if (d >= startDate && d <= endDate) {
                deadlines.push({
                    type: typ || item.id.toUpperCase(),
                    label: (lbl || item.label) + labelSuffix,
                    date: d,
                    category: item.category,
                    source: 'taxesImpots',
                    itemId: item.id,
                    siret: siret || item.siret
                });
            }
        }

        if (item.periodicite === 'mensuel') {
            for (let y = startYear; y <= endYear; y++) {
                for (let m = 0; m < 12; m++) {
                    const d = new Date(y, m, Math.min(day, new Date(y, m + 1, 0).getDate()));
                    push(d, item.label, item.id.toUpperCase());
                }
            }
        } else if (item.periodicite === 'trimestriel') {
            const trimestrielMois = [2, 5, 8, 11];
            for (let year = startYear; year <= endYear; year++) {
                for (let i = 0; i < 4; i++) {
                    const m = trimestrielMois[i];
                    const lastDay = new Date(year, m + 1, 0).getDate();
                    const safeDay = Math.min(day, lastDay);
                    const d = new Date(year, m, safeDay);
                    push(d, item.label, item.id.toUpperCase());
                }
                const soldeMonth = Math.min(12, Math.max(1, parseInt(item.soldeMonth, 10) || 4)) - 1;
                const soldeDay = Math.min(31, Math.max(1, parseInt(item.soldeDay, 10) || 19));
                const lastDaySolde = new Date(year, soldeMonth + 1, 0).getDate();
                const safeDaySolde = Math.min(soldeDay, lastDaySolde);
                const dSolde = new Date(year, soldeMonth, safeDaySolde);
                push(dSolde, item.label + ' - Solde à payer', (item.id + '_SOLDE').toUpperCase());
            }
        } else if (item.periodicite === 'semestriel') {
            for (let year = startYear; year <= endYear; year++) {
                for (let i = 0; i < 2; i++) {
                    const m = (month + i * 6) % 12;
                    const lastDay = new Date(year, m + 1, 0).getDate();
                    const safeDay = Math.min(day, lastDay);
                    const d = new Date(year, m, safeDay);
                    push(d, item.label, item.id.toUpperCase());
                }
            }
        } else {
            for (let year = startYear; year <= endYear; year++) {
                const lastDay = new Date(year, month + 1, 0).getDate();
                const safeDay = Math.min(day, lastDay);
                const d = new Date(year, month, safeDay);
                push(d, item.label, item.id.toUpperCase());
            }
        }
        return deadlines;
    }

    function getDeadlinesForPeriod(startDate, endDate, siretsInfo) {
        const deadlines = [];
        const sirets = siretsInfo && siretsInfo.length > 0 ? siretsInfo : [];

        if (sirets.length === 0) {
            const all = loadAll();
            sirets.push(...Object.keys(all).map(k => ({ siret: k, label: k === 'default' ? 'Société' : k })));
        }

        sirets.forEach(({ siret, label }) => {
            const items = loadItems(siret);
            items.forEach(item => {
                deadlines.push(...getDeadlinesForItem(item, startDate, endDate, label, siret));
            });
        });

        return deadlines.sort((a, b) => new Date(a.date) - new Date(b.date));
    }

    window.taxesImpotsManager = {
        getItems: loadItems,
        saveItems: saveItems,
        addItem: addItem,
        removeItem: removeItem,
        getDefaults: () => [...DEFAULTS],
        getDeadlinesForPeriod: getDeadlinesForPeriod,
        loadAll: loadAll,
        resetToDefaults: (siret) => saveItems(siret, [...DEFAULTS])
    };

    window.getTaxesImpotsDeadlines = function(startDate, endDate) {
        const sirets = typeof getSiretsGeresParUtilisateur === 'function' ? getSiretsGeresParUtilisateur() : [];
        const siretsInfo = sirets.map(s => ({ siret: s.siret, label: s.label || s.siret }));
        if (siretsInfo.length === 0) siretsInfo.push({ siret: 'default', label: 'Société' });
        return taxesImpotsManager.getDeadlinesForPeriod(startDate, endDate, siretsInfo);
    };

    console.log('✅ Taxes et Impôts (taxes-impots-manager.js) prêt');
})();
