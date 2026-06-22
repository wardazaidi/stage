/**
 * ============================================
 * 🔍 SEARCH MANAGER - VERSION 2.0.0
 * Recherche globale avancée dans toutes les données
 * ============================================
 */

class SearchManager {
    constructor() {
        this.version = '2.0.0';
        this.searchIndex = null;
        this.lastSearchResults = [];
        this.isSearchModalOpen = false;
        this.init();
        console.log('✅ SearchManager initialisé');
    }

    /**
     * Initialisation
     */
    init() {
        // Raccourci clavier Ctrl+K
        document.addEventListener('keydown', (e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
                e.preventDefault();
                this.showSearchModal();
            }
        });

        // Fermer avec Escape
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && this.isSearchModalOpen) {
                this.closeSearchModal();
            }
        });
    }

    /**
     * Construire l'index de recherche
     */
    buildSearchIndex() {
        const currentAdmin = dataManager.getCurrentAdministrateur();
        if (!currentAdmin) return null;

        const index = {
            dirigeant: [],
            societe: [],
            juridique: [],
            social: [],
            fiscal: [],
            exercices: [],
            associes: []
        };

        // Dirigeant
        if (currentAdmin.dirigeant) {
            const d = currentAdmin.dirigeant;
            index.dirigeant.push({
                category: 'dirigeant',
                label: 'Dirigeant',
                field: 'nom',
                value: d.nom || '',
                display: `Nom : ${d.nom || 'Non renseigné'}`,
                path: 'profile'
            });
            index.dirigeant.push({
                category: 'dirigeant',
                label: 'Dirigeant',
                field: 'prenom',
                value: d.prenom || '',
                display: `Prénom : ${d.prenom || 'Non renseigné'}`,
                path: 'profile'
            });
            index.dirigeant.push({
                category: 'dirigeant',
                label: 'Dirigeant',
                field: 'email',
                value: d.email || '',
                display: `Email : ${d.email || 'Non renseigné'}`,
                path: 'profile'
            });
            index.dirigeant.push({
                category: 'dirigeant',
                label: 'Dirigeant',
                field: 'telephone',
                value: d.telephone || '',
                display: `Téléphone : ${d.telephone || 'Non renseigné'}`,
                path: 'profile'
            });
        }

        // Juridique
        if (currentAdmin.societe && currentAdmin.societe.juridique) {
            const j = currentAdmin.societe.juridique;
            const juridiqueFields = [
                'raisonSociale', 'formeJuridique', 'siret', 'capital',
                'adresse', 'codePostal', 'ville', 'pays', 'rcs',
                'objetSocial', 'duree', 'dateCloture'
            ];

            juridiqueFields.forEach(field => {
                if (j[field] !== undefined && j[field] !== null && j[field] !== '') {
                    index.juridique.push({
                        category: 'juridique',
                        label: 'Juridique',
                        field: field,
                        value: String(j[field]),
                        display: `${this.formatFieldName(field)} : ${j[field]}`,
                        path: 'juridique'
                    });
                }
            });
        }

        // Social
        if (currentAdmin.societe && currentAdmin.societe.social) {
            const s = currentAdmin.societe.social;
            const socialFields = [
                'urssaf', 'conventionCollective', 'nombreSalaries', 'codeIDCC'
            ];

            socialFields.forEach(field => {
                if (s[field] !== undefined && s[field] !== null && s[field] !== '') {
                    index.social.push({
                        category: 'social',
                        label: 'Social',
                        field: field,
                        value: String(s[field]),
                        display: `${this.formatFieldName(field)} : ${s[field]}`,
                        path: 'social'
                    });
                }
            });
        }

        // Fiscal
        if (currentAdmin.societe && currentAdmin.societe.fiscal) {
            const f = currentAdmin.societe.fiscal;
            const fiscalFields = [
                'tvaIntracommunautaire', 'regimeFiscal', 'regimeTVA',
                'centreImpots', 'numeroTVA', 'numeroSIREN', 'numeroRCS'
            ];

            fiscalFields.forEach(field => {
                if (f[field] !== undefined && f[field] !== null && f[field] !== '') {
                    index.fiscal.push({
                        category: 'fiscal',
                        label: 'Fiscal',
                        field: field,
                        value: String(f[field]),
                        display: `${this.formatFieldName(field)} : ${f[field]}`,
                        path: 'fiscal'
                    });
                }
            });
        }

        // Exercices
        if (currentAdmin.societe && currentAdmin.societe.exercices) {
            currentAdmin.societe.exercices.forEach(exercice => {
                index.exercices.push({
                    category: 'exercice',
                    label: 'Exercice',
                    field: 'codeExercice',
                    value: exercice.codeExercice || '',
                    display: `Exercice : ${exercice.codeExercice || 'N/A'}`,
                    path: 'exercices',
                    exerciceId: exercice.id,
                    dateDebut: exercice.dateDebut,
                    dateFin: exercice.dateFin
                });
            });
        }

        // Associés
        if (currentAdmin.societe && currentAdmin.societe.associes) {
            currentAdmin.societe.associes.forEach((associe, index) => {
                if (associe.nom) {
                    index.associes.push({
                        category: 'associe',
                        label: 'Associé',
                        field: 'nom',
                        value: associe.nom,
                        display: `Associé : ${associe.nom} ${associe.prenom || ''}`,
                        path: 'associes',
                        associeIndex: index
                    });
                }
            });
        }

        this.searchIndex = index;
        return index;
    }

    /**
     * Formater le nom d'un champ pour l'affichage
     */
    formatFieldName(field) {
        const fieldNames = {
            raisonSociale: 'Raison sociale',
            formeJuridique: 'Forme juridique',
            siret: 'SIRET',
            capital: 'Capital',
            adresse: 'Adresse',
            codePostal: 'Code postal',
            ville: 'Ville',
            pays: 'Pays',
            rcs: 'RCS',
            objetSocial: 'Objet social',
            duree: 'Durée',
            dateCloture: 'Date de clôture',
            urssaf: 'URSSAF',
            conventionCollective: 'Convention collective',
            nombreSalaries: 'Nombre de salariés',
            codeIDCC: 'Code IDCC',
            tvaIntracommunautaire: 'TVA intracommunautaire',
            regimeFiscal: 'Régime fiscal',
            regimeTVA: 'Régime TVA',
            centreImpots: 'Centre des impôts',
            numeroTVA: 'Numéro TVA',
            numeroSIREN: 'Numéro SIREN',
            numeroRCS: 'Numéro RCS'
        };
        return fieldNames[field] || field;
    }

    /**
     * Rechercher dans l'index
     */
    search(query, filters = {}) {
        if (!query || query.trim() === '') {
            this.lastSearchResults = [];
            return [];
        }

        // Reconstruire l'index si nécessaire
        if (!this.searchIndex) {
            this.buildSearchIndex();
        }

        const results = [];
        const queryLower = query.toLowerCase().trim();
        const queryWords = queryLower.split(/\s+/);

        // Parcourir toutes les catégories
        Object.keys(this.searchIndex).forEach(category => {
            // Filtrer par catégorie si spécifié
            if (filters.category && filters.category !== category) {
                return;
            }

            this.searchIndex[category].forEach(item => {
                const valueLower = item.value.toLowerCase();
                
                // Recherche par mots-clés (tous les mots doivent être présents)
                const matches = queryWords.every(word => valueLower.includes(word));
                
                if (matches) {
                    // Calculer le score de pertinence
                    let score = 0;
                    
                    // Correspondance exacte = score élevé
                    if (valueLower === queryLower) {
                        score = 100;
                    }
                    // Commence par la requête = score moyen-élevé
                    else if (valueLower.startsWith(queryLower)) {
                        score = 80;
                    }
                    // Contient la requête = score moyen
                    else {
                        score = 50;
                    }

                    // Bonus si le champ correspond au nom du champ
                    if (item.field.toLowerCase().includes(queryLower)) {
                        score += 10;
                    }

                    results.push({
                        ...item,
                        score: score,
                        highlight: this.highlightMatch(item.value, query)
                    });
                }
            });
        });

        // Trier par score décroissant
        results.sort((a, b) => b.score - a.score);

        // Limiter à 20 résultats
        this.lastSearchResults = results.slice(0, 20);
        return this.lastSearchResults;
    }

    /**
     * Mettre en évidence les correspondances
     */
    highlightMatch(text, query) {
        if (!text || !query) return text;
        const regex = new RegExp(`(${query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi');
        return text.replace(regex, '<mark>$1</mark>');
    }

    /**
     * Obtenir les suggestions de recherche
     */
    getSuggestions(query) {
        if (!query || query.trim() === '') {
            return [];
        }

        const suggestions = new Set();
        const queryLower = query.toLowerCase().trim();

        // Reconstruire l'index si nécessaire
        if (!this.searchIndex) {
            this.buildSearchIndex();
        }

        // Parcourir toutes les valeurs
        Object.keys(this.searchIndex).forEach(category => {
            this.searchIndex[category].forEach(item => {
                const valueLower = item.value.toLowerCase();
                if (valueLower.includes(queryLower) && valueLower !== queryLower) {
                    // Suggérer le début de la valeur
                    const words = item.value.split(/\s+/);
                    words.forEach(word => {
                        if (word.toLowerCase().startsWith(queryLower) && word.length > query.length) {
                            suggestions.add(word);
                        }
                    });
                }
            });
        });

        return Array.from(suggestions).slice(0, 5);
    }

    /**
     * Naviguer vers un résultat
     */
    navigateToResult(result) {
        // Fermer le modal
        this.closeSearchModal();

        // Naviguer vers la vue appropriée
        if (typeof window.showView === 'function') {
            window.showView(result.path);
        }

        // Scroll vers le champ si possible
        setTimeout(() => {
            this.scrollToField(result);
        }, 300);
    }

    /**
     * Scroll vers un champ spécifique
     */
    scrollToField(result) {
        // Essayer de trouver le champ dans le DOM
        const fieldId = result.field;
        const fieldElement = document.getElementById(fieldId) || 
                           document.querySelector(`[name="${fieldId}"]`) ||
                           document.querySelector(`[data-field="${fieldId}"]`);

        if (fieldElement) {
            fieldElement.scrollIntoView({ behavior: 'smooth', block: 'center' });
            
            // Mettre en surbrillance temporaire
            fieldElement.style.transition = 'all 0.3s ease';
            fieldElement.style.boxShadow = '0 0 0 4px rgba(99, 102, 241, 0.3)';
            fieldElement.style.backgroundColor = 'rgba(99, 102, 241, 0.1)';
            
            setTimeout(() => {
                fieldElement.style.boxShadow = '';
                fieldElement.style.backgroundColor = '';
            }, 2000);
        }
    }

    /**
     * Afficher le modal de recherche
     */
    showSearchModal() {
        if (this.isSearchModalOpen) return;

        // Reconstruire l'index
        this.buildSearchIndex();

        const modalHtml = `
            <div class="modal-overlay" id="searchModal" style="background: rgba(15, 23, 42, 0.8); backdrop-filter: blur(8px);" onclick="searchManager.closeSearchModal()">
                <div class="modal" style="max-width: 700px; margin-top: 10vh;" onclick="event.stopPropagation()">
                    <div class="modal-body" style="padding: 0;">
                        <!-- Barre de recherche -->
                        <div style="padding: 20px; border-bottom: 1px solid var(--border-color);">
                            <div style="position: relative;">
                                <input 
                                    type="text" 
                                    id="searchInput" 
                                    placeholder="Rechercher dans toutes les données... (Ctrl+K)" 
                                    autocomplete="off"
                                    style="width: 100%; padding: 14px 50px 14px 16px; border: 2px solid var(--border-color); border-radius: 10px; font-size: 16px; background: var(--bg-white); color: var(--text-primary);"
                                />
                                <span style="position: absolute; right: 16px; top: 50%; transform: translateY(-50%); font-size: 20px; opacity: 0.5;">🔍</span>
                            </div>
                            <div id="searchSuggestions" style="margin-top: 8px; display: none; flex-wrap: wrap; gap: 6px;"></div>
                        </div>

                        <!-- Filtres -->
                        <div style="padding: 12px 20px; border-bottom: 1px solid var(--border-color); background: var(--bg-light); display: flex; gap: 8px; flex-wrap: wrap;">
                            <button class="search-filter-btn active" data-filter="all" onclick="searchManager.setFilter('all')" style="padding: 6px 12px; border: 1px solid var(--border-color); border-radius: 6px; background: white; cursor: pointer; font-size: 12px; transition: all 0.2s;">
                                Tous
                            </button>
                            <button class="search-filter-btn" data-filter="dirigeant" onclick="searchManager.setFilter('dirigeant')" style="padding: 6px 12px; border: 1px solid var(--border-color); border-radius: 6px; background: white; cursor: pointer; font-size: 12px; transition: all 0.2s;">
                                👤 Dirigeant
                            </button>
                            <button class="search-filter-btn" data-filter="juridique" onclick="searchManager.setFilter('juridique')" style="padding: 6px 12px; border: 1px solid var(--border-color); border-radius: 6px; background: white; cursor: pointer; font-size: 12px; transition: all 0.2s;">
                                ⚖️ Juridique
                            </button>
                            <button class="search-filter-btn" data-filter="social" onclick="searchManager.setFilter('social')" style="padding: 6px 12px; border: 1px solid var(--border-color); border-radius: 6px; background: white; cursor: pointer; font-size: 12px; transition: all 0.2s;">
                                👷 Social
                            </button>
                            <button class="search-filter-btn" data-filter="fiscal" onclick="searchManager.setFilter('fiscal')" style="padding: 6px 12px; border: 1px solid var(--border-color); border-radius: 6px; background: white; cursor: pointer; font-size: 12px; transition: all 0.2s;">
                                💰 Fiscal
                            </button>
                            <button class="search-filter-btn" data-filter="exercice" onclick="searchManager.setFilter('exercice')" style="padding: 6px 12px; border: 1px solid var(--border-color); border-radius: 6px; background: white; cursor: pointer; font-size: 12px; transition: all 0.2s;">
                                📊 Exercices
                            </button>
                            <button class="search-filter-btn" data-filter="associe" onclick="searchManager.setFilter('associe')" style="padding: 6px 12px; border: 1px solid var(--border-color); border-radius: 6px; background: white; cursor: pointer; font-size: 12px; transition: all 0.2s;">
                                👥 Associés
                            </button>
                        </div>

                        <!-- Résultats -->
                        <div id="searchResults" style="max-height: 400px; overflow-y: auto; padding: 12px;">
                            <div style="text-align: center; padding: 40px; color: var(--text-secondary);">
                                <div style="font-size: 48px; margin-bottom: 12px;">🔍</div>
                                <div style="font-size: 14px;">Tapez pour rechercher dans toutes vos données</div>
                                <div style="font-size: 12px; margin-top: 8px; opacity: 0.7;">Utilisez Ctrl+K pour ouvrir rapidement</div>
                            </div>
                        </div>

                        <!-- Footer -->
                        <div style="padding: 12px 20px; border-top: 1px solid var(--border-color); background: var(--bg-light); display: flex; justify-content: space-between; align-items: center; font-size: 12px; color: var(--text-secondary);">
                            <div>
                                <kbd style="padding: 4px 8px; background: white; border: 1px solid var(--border-color); border-radius: 4px; font-family: monospace;">↑↓</kbd> Naviguer
                                <kbd style="padding: 4px 8px; background: white; border: 1px solid var(--border-color); border-radius: 4px; font-family: monospace; margin-left: 8px;">↵</kbd> Sélectionner
                                <kbd style="padding: 4px 8px; background: white; border: 1px solid var(--border-color); border-radius: 4px; font-family: monospace; margin-left: 8px;">Esc</kbd> Fermer
                            </div>
                            <div id="searchResultsCount" style="font-weight: 600;"></div>
                        </div>
                    </div>
                </div>
            </div>
        `;

        document.body.insertAdjacentHTML('beforeend', modalHtml);
        this.isSearchModalOpen = true;

        // Focus sur l'input
        setTimeout(() => {
            const input = document.getElementById('searchInput');
            if (input) {
                input.focus();
                
                // Écouter les changements
                input.addEventListener('input', (e) => {
                    this.handleSearchInput(e.target.value);
                });

                // Navigation clavier
                input.addEventListener('keydown', (e) => {
                    this.handleSearchKeydown(e);
                });
            }
        }, 100);

        // Initialiser le filtre
        this.currentFilter = 'all';
    }

    /**
     * Gérer la saisie dans la recherche
     */
    handleSearchInput(query) {
        // Afficher les suggestions
        const suggestions = this.getSuggestions(query);
        const suggestionsEl = document.getElementById('searchSuggestions');
        if (suggestionsEl) {
            if (suggestions.length > 0) {
                suggestionsEl.style.display = 'flex';
                suggestionsEl.innerHTML = suggestions.map(s => `
                    <button onclick="document.getElementById('searchInput').value='${s}'; searchManager.handleSearchInput('${s}')" 
                            style="padding: 4px 10px; background: rgba(99, 102, 241, 0.1); border: 1px solid rgba(99, 102, 241, 0.3); border-radius: 6px; font-size: 12px; cursor: pointer; color: var(--primary-color);">
                        ${s}
                    </button>
                `).join('');
            } else {
                suggestionsEl.style.display = 'none';
            }
        }

        // Rechercher
        const results = this.search(query, { category: this.currentFilter === 'all' ? null : this.currentFilter });
        this.displayResults(results);
    }

    /**
     * Gérer la navigation clavier
     */
    handleSearchKeydown(e) {
        const results = document.querySelectorAll('.search-result-item');
        let currentIndex = -1;

        results.forEach((item, index) => {
            if (item.classList.contains('selected')) {
                currentIndex = index;
            }
        });

        if (e.key === 'ArrowDown') {
            e.preventDefault();
            const nextIndex = currentIndex < results.length - 1 ? currentIndex + 1 : 0;
            this.selectResult(nextIndex);
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            const nextIndex = currentIndex > 0 ? currentIndex - 1 : results.length - 1;
            this.selectResult(nextIndex);
        } else if (e.key === 'Enter') {
            e.preventDefault();
            if (currentIndex >= 0 && results[currentIndex]) {
                const result = this.lastSearchResults[currentIndex];
                if (result) {
                    this.navigateToResult(result);
                }
            }
        }
    }

    /**
     * Sélectionner un résultat
     */
    selectResult(index) {
        const results = document.querySelectorAll('.search-result-item');
        results.forEach((item, i) => {
            if (i === index) {
                item.classList.add('selected');
                item.scrollIntoView({ block: 'nearest' });
            } else {
                item.classList.remove('selected');
            }
        });
    }

    /**
     * Afficher les résultats
     */
    displayResults(results) {
        const resultsEl = document.getElementById('searchResults');
        const countEl = document.getElementById('searchResultsCount');

        if (!resultsEl) return;

        if (results.length === 0) {
            resultsEl.innerHTML = `
                <div style="text-align: center; padding: 40px; color: var(--text-secondary);">
                    <div style="font-size: 48px; margin-bottom: 12px;">🔍</div>
                    <div style="font-size: 14px;">Aucun résultat trouvé</div>
                </div>
            `;
            if (countEl) countEl.textContent = '';
            return;
        }

        // Grouper par catégorie
        const grouped = {};
        results.forEach(result => {
            if (!grouped[result.category]) {
                grouped[result.category] = [];
            }
            grouped[result.category].push(result);
        });

        let html = '';
        Object.keys(grouped).forEach(category => {
            const categoryResults = grouped[category];
            html += `
                <div style="margin-bottom: 16px;">
                    <div style="font-size: 11px; font-weight: 600; color: var(--text-secondary); text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 8px; padding: 0 12px;">
                        ${this.getCategoryIcon(category)} ${categoryResults[0].label} (${categoryResults.length})
                    </div>
                    ${categoryResults.map((result, index) => `
                        <div class="search-result-item" onclick="searchManager.navigateToResult(searchManager.lastSearchResults[${results.indexOf(result)}])" 
                             style="padding: 12px; margin: 4px 12px; border-radius: 8px; cursor: pointer; transition: all 0.2s; border: 2px solid transparent;"
                             onmouseover="this.style.background='var(--bg-light)'; this.style.borderColor='var(--primary-color)';"
                             onmouseout="this.style.background='transparent'; this.style.borderColor='transparent';">
                            <div style="font-weight: 600; font-size: 13px; color: var(--text-primary); margin-bottom: 4px;">
                                ${result.display}
                            </div>
                            <div style="font-size: 11px; color: var(--text-secondary);">
                                ${this.getCategoryPath(category)} → ${this.formatFieldName(result.field)}
                            </div>
                        </div>
                    `).join('')}
                </div>
            `;
        });

        resultsEl.innerHTML = html;
        if (countEl) countEl.textContent = `${results.length} résultat${results.length > 1 ? 's' : ''}`;
    }

    /**
     * Obtenir l'icône d'une catégorie
     */
    getCategoryIcon(category) {
        const icons = {
            dirigeant: '👤',
            juridique: '⚖️',
            social: '👷',
            fiscal: '💰',
            exercice: '📊',
            associe: '👥'
        };
        return icons[category] || '📄';
    }

    /**
     * Obtenir le chemin d'une catégorie
     */
    getCategoryPath(category) {
        const paths = {
            dirigeant: 'Mon Profil',
            juridique: 'Juridique',
            social: 'Social',
            fiscal: 'Fiscal',
            exercice: 'Exercices',
            associe: 'Associés'
        };
        return paths[category] || category;
    }

    /**
     * Définir un filtre
     */
    setFilter(category) {
        this.currentFilter = category;
        
        // Mettre à jour les boutons
        document.querySelectorAll('.search-filter-btn').forEach(btn => {
            if (btn.dataset.filter === category) {
                btn.classList.add('active');
                btn.style.background = 'var(--primary-color)';
                btn.style.color = 'white';
                btn.style.borderColor = 'var(--primary-color)';
            } else {
                btn.classList.remove('active');
                btn.style.background = 'white';
                btn.style.color = 'var(--text-primary)';
                btn.style.borderColor = 'var(--border-color)';
            }
        });

        // Refaire la recherche
        const input = document.getElementById('searchInput');
        if (input && input.value) {
            this.handleSearchInput(input.value);
        }
    }

    /**
     * Fermer le modal de recherche
     */
    closeSearchModal() {
        const modal = document.getElementById('searchModal');
        if (modal) {
            modal.remove();
        }
        this.isSearchModalOpen = false;
        this.lastSearchResults = [];
    }
}

// ============================================
// INSTANCE GLOBALE
// ============================================

const searchManager = new SearchManager();
window.searchManager = searchManager;

console.log('✅ SearchManager prêt');



