/**
 * ============================================
 * 📄 DOCUMENT GENERATOR - VERSION 2.0.0
 * Génération automatique de documents avec templates
 * ============================================
 */

class DocumentGenerator {
    constructor() {
        this.version = '2.0.0';
        this.templates = this.loadTemplates();
        console.log('✅ DocumentGenerator initialisé');
    }

    /**
     * Charger les templates depuis localStorage
     */
    loadTemplates() {
        try {
            const stored = localStorage.getItem('documentTemplates');
            return stored ? JSON.parse(stored) : this.getDefaultTemplates();
        } catch (error) {
            console.error('❌ Erreur chargement templates:', error);
            return this.getDefaultTemplates();
        }
    }

    /**
     * Sauvegarder les templates
     */
    saveTemplates() {
        try {
            localStorage.setItem('documentTemplates', JSON.stringify(this.templates));
        } catch (error) {
            console.error('❌ Erreur sauvegarde templates:', error);
        }
    }

    /**
     * Obtenir les templates par défaut
     */
    getDefaultTemplates() {
        return {
            'pv-ag': {
                id: 'pv-ag',
                name: 'Procès-Verbal d\'Assemblée Générale',
                category: 'juridique',
                content: `PROCÈS-VERBAL D'ASSEMBLÉE GÉNÉRALE

{{societe.raisonSociale}}
{{societe.formeJuridique}}
SIRET : {{societe.siret}}
{{societe.adresse}}, {{societe.codePostal}} {{societe.ville}}

PROCÈS-VERBAL DE L'ASSEMBLÉE GÉNÉRALE {{date}}

L'assemblée générale de la société {{societe.raisonSociale}} s'est réunie le {{date}} à {{lieu}}.

PRÉSENTS :
{{#associes}}
- {{titre}} {{nom}} {{prenom}}, représentant {{nombreParts}} parts ({{pourcentageCapital}}% du capital)
{{/associes}}

ORDRE DU JOUR :
1. Approbation des comptes de l'exercice {{exercice.codeExercice}}
2. Affectation du résultat
3. Questions diverses

DÉCISIONS :

1. APPROBATION DES COMPTES
L'assemblée générale approuve les comptes de l'exercice clos le {{exercice.dateFin}}.

2. AFFECTATION DU RÉSULTAT
L'assemblée générale décide de l'affectation du résultat selon les modalités suivantes :
- Résultat net : {{resultatNet}} €
- Affectation : {{affectationResultat}}

3. QUESTIONS DIVERSES
{{questionsDiverses}}

L'assemblée générale a pris fin à {{heureFin}}.

Fait à {{lieu}}, le {{date}}

{{#associes}}
{{titre}} {{nom}} {{prenom}}
{{/associes}}

Signature électronique : {{signatureDate}}`
            },
            'contrat-associe': {
                id: 'contrat-associe',
                name: 'Contrat d\'Associé',
                category: 'juridique',
                content: `CONTRAT D'ASSOCIÉ

ENTRE LES SOUSSIGNÉS :

La société {{societe.raisonSociale}}, {{societe.formeJuridique}}, au capital de {{societe.capitalSocial}} €,
immatriculée au RCS de {{societe.ville}} sous le numéro {{societe.numeroRCS}},
SIRET : {{societe.siret}},
dont le siège social est situé {{societe.adresse}}, {{societe.codePostal}} {{societe.ville}},
représentée par {{dirigeant.titre}} {{dirigeant.nom}} {{dirigeant.prenom}} en qualité de {{dirigeant.fonction}},

D'UNE PART,

ET

{{associe.titre}} {{associe.nom}} {{associe.prenom}},
né(e) le {{associe.dateNaissance}} à {{associe.lieuNaissance}},
de nationalité {{associe.nationalite}},
demeurant {{associe.adresse}}, {{associe.codePostal}} {{associe.ville}},

D'AUTRE PART,

IL A ÉTÉ CONVENU ET ARRÊTÉ CE QUI SUIT :

ARTICLE 1 - OBJET
Le présent contrat a pour objet de définir les conditions d'entrée de {{associe.titre}} {{associe.nom}} {{associe.prenom}} dans le capital de la société {{societe.raisonSociale}}.

ARTICLE 2 - PARTS SOCIALES
{{associe.titre}} {{associe.nom}} {{associe.prenom}} acquiert {{associe.nombreParts}} parts sociales d'une valeur unitaire de {{montantPart}} €, soit un montant total de {{associe.montantParts}} €.

ARTICLE 3 - POURCENTAGE DU CAPITAL
Cette acquisition représente {{associe.pourcentageCapital}}% du capital social et {{associe.pourcentageDroitsVote}}% des droits de vote.

ARTICLE 4 - DATE D'EFFET
Le présent contrat prend effet à compter du {{associe.dateEntree}}.

Fait à {{lieu}}, le {{date}}

{{societe.raisonSociale}}
{{dirigeant.titre}} {{dirigeant.nom}} {{dirigeant.prenom}}

{{associe.titre}} {{associe.nom}} {{associe.prenom}}

Signature électronique : {{signatureDate}}`
            },
            'lettre-demission': {
                id: 'lettre-demission',
                name: 'Lettre de Démission d\'Associé',
                category: 'juridique',
                content: `LETTRE DE DÉMISSION D'ASSOCIÉ

{{date}}

À l'attention de
{{societe.raisonSociale}}
{{societe.adresse}}
{{societe.codePostal}} {{societe.ville}}

Objet : Démission de mes fonctions d'associé

Madame, Monsieur,

Je soussigné(e), {{associe.titre}} {{associe.nom}} {{associe.prenom}},
détenant {{associe.nombreParts}} parts sociales représentant {{associe.pourcentageCapital}}% du capital social,
vous informe par la présente de ma décision de démissionner de mes fonctions d'associé au sein de la société {{societe.raisonSociale}}.

Ma démission prendra effet à compter du {{associe.dateSortie}}.

Je vous prie de bien vouloir procéder aux formalités nécessaires pour le rachat de mes parts sociales conformément aux statuts de la société.

Je reste à votre disposition pour toute information complémentaire.

Veuillez agréer, Madame, Monsieur, l'expression de mes salutations distinguées.

{{associe.titre}} {{associe.nom}} {{associe.prenom}}
{{associe.adresse}}
{{associe.codePostal}} {{associe.ville}}

Signature électronique : {{signatureDate}}`
            },
            'attestation-fiscale': {
                id: 'attestation-fiscale',
                name: 'Attestation Fiscale',
                category: 'fiscal',
                content: `ATTESTATION FISCALE

{{societe.raisonSociale}}
{{societe.formeJuridique}}
SIRET : {{societe.siret}}
{{societe.adresse}}, {{societe.codePostal}} {{societe.ville}}

Je soussigné(e), {{dirigeant.titre}} {{dirigeant.nom}} {{dirigeant.prenom}}, en qualité de dirigeant de la société {{societe.raisonSociale}},

ATTESTE que :

1. La société est immatriculée au RCS de {{societe.ville}} sous le numéro {{societe.numeroRCS}}.

2. Le numéro de TVA intracommunautaire est : {{fiscal.numeroTVA}}.

3. Le régime fiscal applicable est : {{fiscal.regimeFiscal}}.

4. Le régime de TVA est : {{fiscal.regimeTVA}}.

5. Le centre des impôts compétent est : {{fiscal.centreImpots}}.

6. Le type d'impôt est : {{fiscal.typeImpot}}.

7. La catégorie de revenu est : {{fiscal.categorieRevenu}}.

Fait à {{lieu}}, le {{date}}

{{dirigeant.titre}} {{dirigeant.nom}} {{dirigeant.prenom}}
Dirigeant de {{societe.raisonSociale}}

Signature électronique : {{signatureDate}}`
            }
        };
    }

    /**
     * Remplacer les variables dans un template
     */
    replaceVariables(template, data) {
        let content = template;
        
        // Remplacer les variables simples {{variable}}
        content = content.replace(/\{\{(\w+)\}\}/g, (match, key) => {
            return this.getNestedValue(data, key) || match;
        });

        // Remplacer les variables imbriquées {{object.property}}
        content = content.replace(/\{\{([\w.]+)\}\}/g, (match, path) => {
            return this.getNestedValue(data, path) || match;
        });

        // Gérer les boucles {{#array}}...{{/array}}
        content = content.replace(/\{\{#(\w+)\}\}([\s\S]*?)\{\{\/\1\}\}/g, (match, key, loopContent) => {
            const array = this.getNestedValue(data, key);
            if (Array.isArray(array)) {
                return array.map(item => {
                    let itemContent = loopContent;
                    itemContent = itemContent.replace(/\{\{(\w+)\}\}/g, (m, k) => {
                        return item[k] || '';
                    });
                    return itemContent;
                }).join('\n');
            }
            return '';
        });

        // Remplacer les dates
        content = content.replace(/\{\{date\}\}/g, new Date().toLocaleDateString('fr-FR', {
            day: '2-digit',
            month: 'long',
            year: 'numeric'
        }));

        content = content.replace(/\{\{signatureDate\}\}/g, new Date().toLocaleString('fr-FR'));

        return content;
    }

    /**
     * Obtenir une valeur imbriquée
     */
    getNestedValue(obj, path) {
        return path.split('.').reduce((current, key) => {
            return current && current[key] !== undefined ? current[key] : null;
        }, obj) || '';
    }

    /**
     * Générer un document
     */
    generateDocument(templateId, data = {}) {
        const template = this.templates[templateId];
        if (!template) {
            throw new Error(`Template ${templateId} non trouvé`);
        }

        // Récupérer les données de la société de manière sécurisée
        let currentAdmin = null;
        
        try {
            // Essayer d'accéder à currentAdmin via window d'abord
            if (typeof window !== 'undefined' && typeof window.currentAdmin !== 'undefined') {
                currentAdmin = window.currentAdmin;
            }
            // Sinon, essayer via dataManager
            else if (typeof dataManager !== 'undefined' && typeof dataManager.getCurrentAdministrateur === 'function') {
                currentAdmin = dataManager.getCurrentAdministrateur();
            }
            // Dernière tentative : vérifier si currentAdmin existe dans le scope global
            else if (typeof globalThis !== 'undefined' && typeof globalThis.currentAdmin !== 'undefined') {
                currentAdmin = globalThis.currentAdmin;
            }
        } catch (error) {
            console.warn('⚠️ Erreur lors de la récupération de currentAdmin:', error);
        }
        
        if (!currentAdmin || !currentAdmin.societe) {
            throw new Error('Aucune société trouvée. Veuillez vous assurer d\'être connecté et d\'avoir une société configurée.');
        }

        const exercice = currentAdmin.societe.getExerciceActif();
        const societe = currentAdmin.societe;
        const dirigeant = currentAdmin.dirigeant || {};

        // Préparer les données complètes
        const rsRaw = exercice?.juridique?.raisonSociale || societe.raisonSociale || '';
        const raisonSociale = rsRaw ? (typeof formatRaisonSociale === 'function' ? formatRaisonSociale(rsRaw) : String(rsRaw).trim().toUpperCase()) : '';
        const fullData = {
            societe: {
                raisonSociale: raisonSociale,
                formeJuridique: exercice?.juridique?.formeJuridique || '',
                siret: exercice?.juridique?.siret || societe.siret || '',
                adresse: exercice?.juridique?.adresse || '',
                codePostal: exercice?.juridique?.codePostal || '',
                ville: exercice?.juridique?.ville || '',
                capitalSocial: exercice?.juridique?.capitalSocial || 0,
                numeroRCS: exercice?.juridique?.numeroRCS || ''
            },
            dirigeant: {
                titre: dirigeant.titre || '',
                nom: dirigeant.nom || '',
                prenom: dirigeant.prenom || '',
                fonction: 'Dirigeant'
            },
            exercice: exercice ? {
                codeExercice: exercice.codeExercice || '',
                dateDebut: new Date(exercice.dateDebut).toLocaleDateString('fr-FR'),
                dateFin: new Date(exercice.dateFin).toLocaleDateString('fr-FR')
            } : {},
            fiscal: exercice?.fiscal || {},
            associes: exercice?.juridique?.associes || [],
            ...data
        };

        // Générer le contenu
        const content = this.replaceVariables(template.content, fullData);

        return {
            templateId,
            templateName: template.name,
            content,
            generatedAt: new Date().toISOString()
        };
    }

    /**
     * Exporter en PDF
     */
    async exportToPDF(document, filename = null) {
        if (typeof window.jspdf === 'undefined' && typeof window.jsPDF === 'undefined') {
            // Charger jsPDF depuis CDN
            await this.loadScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js');
        }

        let jsPDF;
        if (window.jspdf && window.jspdf.jsPDF) {
            jsPDF = window.jspdf.jsPDF;
        } else if (window.jsPDF) {
            jsPDF = window.jsPDF;
        } else {
            throw new Error('jsPDF n\'a pas pu être chargé');
        }

        const doc = new jsPDF();

        // Configuration
        const pageWidth = doc.internal.pageSize.getWidth();
        const pageHeight = doc.internal.pageSize.getHeight();
        const margin = 20;
        const maxWidth = pageWidth - (margin * 2);
        let y = margin;

        // Titre
        doc.setFontSize(16);
        doc.setFont(undefined, 'bold');
        doc.text(document.templateName, margin, y);
        y += 10;

        // Contenu
        doc.setFontSize(10);
        doc.setFont(undefined, 'normal');
        
        const lines = doc.splitTextToSize(document.content, maxWidth);
        
        lines.forEach(line => {
            if (y > pageHeight - margin) {
                doc.addPage();
                y = margin;
            }
            doc.text(line, margin, y);
            y += 6;
        });

        // Signature électronique en bas
        y += 10;
        if (y > pageHeight - margin) {
            doc.addPage();
            y = margin;
        }
        doc.setFontSize(8);
        doc.setTextColor(128, 128, 128);
        doc.text(`Document généré le ${new Date().toLocaleString('fr-FR')}`, margin, y);

        // Télécharger
        const finalFilename = filename || `${document.templateName.replace(/[^a-zA-Z0-9]/g, '_')}_${new Date().toISOString().split('T')[0]}.pdf`;
        doc.save(finalFilename);
    }

    /**
     * Charger un script dynamiquement
     */
    loadScript(src) {
        return new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = src;
            script.onload = resolve;
            script.onerror = reject;
            document.head.appendChild(script);
        });
    }

    /**
     * Générer le HTML de la vue
     */
    generateGeneratorViewHTML() {
        const templateList = Object.values(this.templates);

        return `
            <!-- En-tête -->
            <div style="background: linear-gradient(135deg, rgba(99, 102, 241, 0.1) 0%, rgba(139, 92, 246, 0.1) 100%); padding: 24px; border-radius: 16px; margin-bottom: 32px; border: 2px solid rgba(99, 102, 241, 0.2);">
                <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 16px;">
                    <div>
                        <h3 style="margin: 0 0 8px 0; font-size: 24px; font-weight: 700; color: var(--primary-color);">
                            📄 Générateur de Documents
                        </h3>
                        <p style="margin: 0; font-size: 14px; color: var(--text-secondary);">
                            Générez automatiquement des documents professionnels depuis vos données
                        </p>
                    </div>
                </div>
            </div>

            <!-- Templates disponibles -->
            <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 24px; margin-bottom: 32px;">
                ${templateList.map(template => `
                    <div class="card" style="border-top: 4px solid var(--primary-color);">
                        <div class="card-header" style="background: linear-gradient(135deg, rgba(99, 102, 241, 0.05) 0%, rgba(139, 92, 246, 0.05) 100%);">
                            <h4 style="margin: 0; font-size: 16px; font-weight: 700;">${template.name}</h4>
                        </div>
                        <div class="card-body" style="padding: 20px;">
                            <p style="color: var(--text-secondary); font-size: 13px; margin-bottom: 16px;">
                                Catégorie : ${this.getCategoryLabel(template.category)}
                            </p>
                            <div style="display: flex; gap: 8px; flex-wrap: wrap;">
                                <button class="btn btn-primary btn-sm" onclick="documentGenerator.showPreview('${template.id}')">
                                    👁️ Aperçu
                                </button>
                                <button class="btn btn-success btn-sm" onclick="documentGenerator.generateAndExport('${template.id}')">
                                    📄 Générer PDF
                                </button>
                                <button class="btn btn-outline btn-sm" onclick="documentGenerator.editTemplate('${template.id}')">
                                    ✏️ Modifier
                                </button>
                            </div>
                        </div>
                    </div>
                `).join('')}
            </div>

            <!-- Gestion des templates -->
            <div class="card" style="border-top: 4px solid #f59e0b;">
                <div class="card-header" style="background: linear-gradient(135deg, rgba(245, 158, 11, 0.05) 0%, rgba(217, 119, 6, 0.05) 100%);">
                    <h4 style="display: flex; align-items: center; gap: 12px; margin: 0; font-size: 18px; font-weight: 700;">
                        <span>⚙️</span>
                        <span>Gestion des Templates</span>
                    </h4>
                </div>
                <div class="card-body" style="padding: 24px;">
                    <button class="btn btn-primary" onclick="documentGenerator.showCreateTemplateModal()">
                        ➕ Créer un nouveau template
                    </button>
                </div>
            </div>
        `;
    }

    /**
     * Obtenir le label d'une catégorie
     */
    getCategoryLabel(category) {
        const labels = {
            'juridique': '⚖️ Juridique',
            'fiscal': '💰 Fiscal',
            'social': '👷 Social',
            'autre': '📋 Autre'
        };
        return labels[category] || category;
    }

    /**
     * Afficher l'aperçu
     */
    showPreview(templateId) {
        try {
            const document = this.generateDocument(templateId);
            
            const modalHtml = `
                <div class="modal-overlay" id="previewModal" onclick="closeModal('previewModal')">
                    <div class="modal" style="max-width: 800px; max-height: 90vh;" onclick="event.stopPropagation()">
                        <div class="modal-header">
                            <h3>👁️ Aperçu - ${document.templateName}</h3>
                            <button class="modal-close" onclick="closeModal('previewModal')">×</button>
                        </div>
                        <div class="modal-body" style="padding: 24px; max-height: 60vh; overflow-y: auto;">
                            <pre style="white-space: pre-wrap; font-family: 'Courier New', monospace; font-size: 12px; line-height: 1.6; color: var(--text-primary); background: var(--bg-light); padding: 20px; border-radius: 8px;">${this.escapeHtml(document.content)}</pre>
                        </div>
                        <div class="modal-footer" style="padding: 20px 24px; border-top: 1px solid var(--border-color); display: flex; justify-content: flex-end; gap: 12px;">
                            <button class="btn btn-secondary" onclick="closeModal('previewModal')">
                                                            Fermer
                            </button>
                            </button>
                            <button class="btn btn-primary" onclick="documentGenerator.generateAndExport('${templateId}'); closeModal('previewModal');">
                                📄 Générer PDF
                            </button>
                        </div>
                    </div>
                </div>
            `;

            document.body.insertAdjacentHTML('beforeend', modalHtml);
        } catch (error) {
            alert(`❌ Erreur : ${error.message}`);
        }
    }

    /**
     * Générer et exporter
     */
    async generateAndExport(templateId) {
        try {
            const document = this.generateDocument(templateId);
            await this.exportToPDF(document);
            if (typeof showNotification === 'function') {
                showNotification('Document généré avec succès !', 'success');
            } else {
                alert('✅ Document généré avec succès !');
            }
        } catch (error) {
            console.error('❌ Erreur génération:', error);
            alert(`❌ Erreur lors de la génération : ${error.message}`);
        }
    }

    /**
     * Échapper le HTML
     */
    escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    /**
     * Afficher le modal de création de template
     */
    showCreateTemplateModal() {
        const modalHtml = `
            <div class="modal-overlay" id="createTemplateModal" onclick="closeModal('createTemplateModal')">
                <div class="modal" style="max-width: 800px;" onclick="event.stopPropagation()">
                    <div class="modal-header">
                        <h3>➕ Créer un nouveau template</h3>
                        <button class="modal-close" onclick="closeModal('createTemplateModal')">×</button>
                    </div>
                    <div class="modal-body" style="padding: 24px;">
                        <div style="margin-bottom: 16px;">
                            <label style="display: block; margin-bottom: 6px; font-weight: 600;">Nom du template</label>
                            <input type="text" id="templateName" class="form-control" placeholder="Ex: Contrat de prestation">
                        </div>
                        <div style="margin-bottom: 16px;">
                            <label style="display: block; margin-bottom: 6px; font-weight: 600;">Catégorie</label>
                            <select id="templateCategory" class="form-control">
                                <option value="juridique">⚖️ Juridique</option>
                                <option value="fiscal">💰 Fiscal</option>
                                <option value="social">👷 Social</option>
                                <option value="autre">📋 Autre</option>
                            </select>
                        </div>
                        <div style="margin-bottom: 16px;">
                            <label style="display: block; margin-bottom: 6px; font-weight: 600;">Contenu du template</label>
                            <textarea id="templateContent" class="form-control" rows="15" placeholder="Utilisez {{variable}} pour insérer des variables. Ex: {{societe.raisonSociale}}"></textarea>
                            <small style="color: var(--text-secondary); font-size: 11px; margin-top: 4px; display: block;">
                                Variables disponibles : {{societe.*}}, {{dirigeant.*}}, {{exercice.*}}, {{fiscal.*}}, {{associes.*}}, {{date}}, {{signatureDate}}
                            </small>
                        </div>
                    </div>
                    <div class="modal-footer" style="padding: 20px 24px; border-top: 1px solid var(--border-color); display: flex; justify-content: flex-end; gap: 12px;">
                        <button class="btn btn-secondary" onclick="closeModal('createTemplateModal')">
                            Annuler
                        </button>
                        <span class="btn btn-outline" style="cursor: default;">Auto-save activé</span>
                    </div>
                </div>
            </div>
        `;

        document.body.insertAdjacentHTML('beforeend', modalHtml);
        const scheduleSave = () => {
            if (this._templateCreateAutoSaveTimer) clearTimeout(this._templateCreateAutoSaveTimer);
            this._templateCreateAutoSaveTimer = setTimeout(() => this.saveNewTemplate({ silent: true, keepOpen: true }), 700);
        };
        ['templateName', 'templateCategory', 'templateContent'].forEach((id) => {
            const el = document.getElementById(id);
            if (!el) return;
            const ev = el.tagName === 'SELECT' ? 'change' : 'input';
            el.addEventListener(ev, scheduleSave);
        });
    }

    /**
     * Sauvegarder un nouveau template
     */
    saveNewTemplate(options = {}) {
        const silent = options.silent === true;
        const keepOpen = options.keepOpen === true;
        const name = document.getElementById('templateName')?.value;
        const category = document.getElementById('templateCategory')?.value;
        const content = document.getElementById('templateContent')?.value;

        if (!name || !content) {
            if (silent) return;
            alert('❌ Veuillez remplir tous les champs obligatoires');
            return;
        }

        const templateId = 'custom_' + Date.now() + '_' + Math.random().toString(36).slice(2, 11);
        
        this.templates[templateId] = {
            id: templateId,
            name: name,
            category: category || 'autre',
            content: content
        };

        this.saveTemplates();
        if (!keepOpen) closeModal('createTemplateModal');
        
        // Rafraîchir la vue
        const container = document.getElementById('documentsGenView');
        if (container) {
            container.innerHTML = this.generateGeneratorViewHTML();
            this.initGeneratorViewEvents();
        }

        if (!silent && typeof showNotification === 'function') {
            showNotification('Template créé avec succès !', 'success');
        }
    }

    /**
     * Éditer un template
     */
    editTemplate(templateId) {
        const template = this.templates[templateId];
        if (!template) {
            alert('❌ Template non trouvé');
            return;
        }

        const modalHtml = `
            <div class="modal-overlay" id="editTemplateModal" onclick="closeModal('editTemplateModal')">
                <div class="modal" style="max-width: 800px;" onclick="event.stopPropagation()">
                    <div class="modal-header">
                        <h3>✏️ Modifier le template</h3>
                        <button class="modal-close" onclick="closeModal('editTemplateModal')">×</button>
                    </div>
                    <div class="modal-body" style="padding: 24px;">
                        <div style="margin-bottom: 16px;">
                            <label style="display: block; margin-bottom: 6px; font-weight: 600;">Nom du template</label>
                            <input type="text" id="editTemplateName" class="form-control" value="${this.escapeHtml(template.name)}">
                        </div>
                        <div style="margin-bottom: 16px;">
                            <label style="display: block; margin-bottom: 6px; font-weight: 600;">Catégorie</label>
                            <select id="editTemplateCategory" class="form-control">
                                <option value="juridique" ${template.category === 'juridique' ? 'selected' : ''}>⚖️ Juridique</option>
                                <option value="fiscal" ${template.category === 'fiscal' ? 'selected' : ''}>💰 Fiscal</option>
                                <option value="social" ${template.category === 'social' ? 'selected' : ''}>👷 Social</option>
                                <option value="autre" ${template.category === 'autre' ? 'selected' : ''}>📋 Autre</option>
                            </select>
                        </div>
                        <div style="margin-bottom: 16px;">
                            <label style="display: block; margin-bottom: 6px; font-weight: 600;">Contenu du template</label>
                            <textarea id="editTemplateContent" class="form-control" rows="15">${this.escapeHtml(template.content)}</textarea>
                            <small style="color: var(--text-secondary); font-size: 11px; margin-top: 4px; display: block;">
                                Variables disponibles : {{societe.*}}, {{dirigeant.*}}, {{exercice.*}}, {{fiscal.*}}, {{associes.*}}, {{date}}, {{signatureDate}}
                            </small>
                        </div>
                    </div>
                    <div class="modal-footer" style="padding: 20px 24px; border-top: 1px solid var(--border-color); display: flex; justify-content: flex-end; gap: 12px;">
                        <button class="btn btn-danger" onclick="documentGenerator.deleteTemplate('${templateId}'); closeModal('editTemplateModal');">
                            🗑️ Supprimer
                        </button>
                        <button class="btn btn-secondary" onclick="closeModal('editTemplateModal')">
                            Annuler
                        </button>
                            <span class="btn btn-outline" style="cursor: default;">Auto-save activé</span>
                    </div>
                </div>
            </div>
        `;

        document.body.insertAdjacentHTML('beforeend', modalHtml);
        const scheduleSave = () => {
            if (this._templateEditAutoSaveTimer) clearTimeout(this._templateEditAutoSaveTimer);
            this._templateEditAutoSaveTimer = setTimeout(() => this.saveEditedTemplate(templateId, { silent: true, keepOpen: true }), 700);
        };
        ['editTemplateName', 'editTemplateCategory', 'editTemplateContent'].forEach((id) => {
            const el = document.getElementById(id);
            if (!el) return;
            const ev = el.tagName === 'SELECT' ? 'change' : 'input';
            el.addEventListener(ev, scheduleSave);
        });
    }

    /**
     * Sauvegarder un template modifié
     */
    saveEditedTemplate(templateId, options = {}) {
        const silent = options.silent === true;
        const keepOpen = options.keepOpen === true;
        const name = document.getElementById('editTemplateName')?.value;
        const category = document.getElementById('editTemplateCategory')?.value;
        const content = document.getElementById('editTemplateContent')?.value;

        if (!name || !content) {
            if (silent) return;
            alert('❌ Veuillez remplir tous les champs obligatoires');
            return;
        }

        if (!this.templates[templateId]) {
            if (silent) return;
            alert('❌ Template non trouvé');
            return;
        }

        this.templates[templateId].name = name;
        this.templates[templateId].category = category || 'autre';
        this.templates[templateId].content = content;

        this.saveTemplates();
        if (!keepOpen) closeModal('editTemplateModal');
        
        // Rafraîchir la vue
        const container = document.getElementById('documentsGenView');
        if (container) {
            container.innerHTML = this.generateGeneratorViewHTML();
            this.initGeneratorViewEvents();
        }

        if (!silent && typeof showNotification === 'function') {
            showNotification('Template modifié avec succès !', 'success');
        }
    }

    /**
     * Supprimer un template
     */
    deleteTemplate(templateId) {
        if (!confirm('Êtes-vous sûr de vouloir supprimer ce template ?')) {
            return;
        }

        if (this.templates[templateId]) {
            delete this.templates[templateId];
            this.saveTemplates();
            
            // Rafraîchir la vue
            const container = document.getElementById('documentsGenView');
            if (container) {
                container.innerHTML = this.generateGeneratorViewHTML();
                this.initGeneratorViewEvents();
            }

            if (typeof showNotification === 'function') {
                showNotification('Template supprimé avec succès !', 'success');
            }
        }
    }

    /**
     * Initialiser les événements
     */
    initGeneratorViewEvents() {
        // Les événements sont déjà dans le HTML via onclick
    }
}

// ============================================
// INSTANCE GLOBALE
// ============================================

const documentGenerator = new DocumentGenerator();
window.documentGenerator = documentGenerator;

console.log('✅ DocumentGenerator prêt');


