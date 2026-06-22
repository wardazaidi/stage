/**
 * ============================================
 * 📥 EXCEL IMPORT MANAGER - VERSION 2.0.0
 * Import et synchronisation de données via fichiers Excel
 * ============================================
 */

/**
 * Schémas canoniques des types d'import — source unique dérivée des classes de données.
 * Quand les classes (Associe, etc.) ou les vues changent, les modèles Excel suivent automatiquement.
 */
/** Noms des feuilles pour le modèle "Tous les champs" (import complet) */
const COMPLET_SHEET_NAMES = {
    associes: 'Associés',
    etablissements: 'Établissements',
    filiales: 'Filiales_Participations',
    utilisateurs: 'Utilisateurs'
};

const IMPORT_SCHEMAS = {
    societes: {
        fields: ['raisonSociale', 'siret', 'dateDebut', 'dateFin'],
        defaultLabels: {
            raisonSociale: 'Raison sociale',
            siret: 'SIRET',
            dateDebut: 'Date début (exercice)',
            dateFin: 'Date fin (exercice)'
        },
        defaultValues: {
            raisonSociale: 'Société Exemple',
            siret: '12345678901234',
            // Format Excel demandé par l'utilisateur : DD/MM/YYYY
            dateDebut: '01/01/2026',
            dateFin: '31/12/2026'
        }
    },
    etablissements: {
        fields: ['denomination', 'siret', 'adresse', 'codePostal', 'ville', 'telephone', 'email', 'activite', 'nombreSalaries'],
        defaultLabels: { denomination: 'Denomination', siret: 'SIRET', adresse: 'Adresse', codePostal: 'Code postal', ville: 'Ville', telephone: 'Telephone', email: 'Email', activite: 'Activite Principale', nombreSalaries: 'Nombre de Salaries' },
        defaultValues: { denomination: 'Exemple SARL', siret: '12345678901234', adresse: '1 Rue Exemple', codePostal: '75001', ville: 'Paris', telephone: '0123456789', email: 'contact@exemple.fr', activite: 'Activité principale', nombreSalaries: 5 }
    },
    filiales: {
        fields: ['societe', 'forme', 'siren', 'siret', 'pourcentageCapital', 'pourcentageVote', 'role'],
        defaultLabels: { societe: 'Société/Dénomination', forme: 'Forme juridique', siren: 'SIREN', siret: 'SIRET', pourcentageCapital: '% Capital', pourcentageVote: '% Droits de vote', role: 'Rôle' },
        defaultValues: { societe: 'Société Exemple', forme: 'SARL', siren: '123456789', siret: '12345678901234', pourcentageCapital: 50, pourcentageVote: 50, role: 'Associé' }
    },
    utilisateurs: {
        fields: ['nom', 'prenom', 'email', 'telephone', 'role', 'actif', 'titre', 'adresse', 'codePostal', 'ville'],
        defaultLabels: { titre: 'Titre', nom: 'Nom', prenom: 'Prenom', email: 'Email', telephone: 'Telephone', role: 'Rôle', actif: 'Actif', adresse: 'Adresse', codePostal: 'Code postal', ville: 'Ville' },
        defaultValues: { titre: 'M.', nom: 'Dupont', prenom: 'Jean', email: 'jean.dupont@example.com', telephone: '0123456789', role: '', actif: true, adresse: '123 Rue Exemple', codePostal: '75001', ville: 'Paris' }
    }
};

class ExcelImportManager {
    constructor() {
        this.version = '2.0.0';
        console.log('✅ ExcelImportManager initialisé');
    }

    isDateFieldName(fieldName) {
        const s = String(fieldName || '').toLowerCase();
        // Détecte les champs contenant "date" ou "expiration..."
        return s.includes('date') || s.includes('expiration');
    }

    /** Normalisation texte pour repérer la ligne d’exemple du modèle Excel (comme import sociétés). */
    _normalizeTextForImportCompare(str) {
        try {
            return String(str || '')
                .normalize('NFD')
                .replace(/[\u0300-\u036f]/g, '')
                .trim()
                .toLowerCase();
        } catch (e) {
            return String(str || '').trim().toLowerCase();
        }
    }

    _normSiret14ForExample(v) {
        let d = String(v || '').replace(/\D/g, '');
        if (!d) return '';
        if (d.length < 14) d = d.padStart(14, '0');
        if (d.length > 14) d = d.slice(-14);
        return d;
    }

    /**
     * Ligne du fichier modèle « Établissements » (à ne pas intégrer comme fiche réelle).
     * Aligné sur IMPORT_SCHEMAS.etablissements.defaultValues.
     */
    isEtablissementTemplateExampleRow(etabData) {
        if (!etabData || typeof etabData !== 'object') return false;
        const def = IMPORT_SCHEMAS.etablissements.defaultValues;
        const denomN = this._normalizeTextForImportCompare(etabData.denomination);
        const defDenomN = this._normalizeTextForImportCompare(def.denomination);
        const s14 = this._normSiret14ForExample(etabData.siret);
        const defS14 = this._normSiret14ForExample(def.siret);
        if (defDenomN && denomN === defDenomN) return true;
        if (defS14 && s14 === defS14) return true;
        return false;
    }

    formatYYYYMMDDToDDMMYYYY(yyyyMmDd) {
        if (!yyyyMmDd || typeof yyyyMmDd !== 'string') return '';
        const s = yyyyMmDd.trim();
        const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if (!m) return '';
        return `${m[3]}/${m[2]}/${m[1]}`;
    }

    /**
     * Convertit une date Excel en format interne "YYYY-MM-DD".
     * Règle demandée : si la date vient en chaîne, elle doit être au format "DD/MM/YYYY".
     * Si Excel fournit un Date ou un serial numérique, on convertit quand même.
     */
    parseExcelDateToYYYYMMDD(v) {
        if (v === undefined || v === null || v === '') return '';

        // Excel date serial (jours depuis 1899-12-30) : conversion robuste
        if (typeof v === 'number' && isFinite(v)) {
            const ms = (v - 25569) * 86400 * 1000;
            const d = new Date(ms);
            if (isNaN(d.getTime())) return '';
            return d.toISOString().split('T')[0];
        }

        if (v instanceof Date) {
            if (isNaN(v.getTime())) return '';
            return v.toISOString().split('T')[0];
        }

        if (typeof v === 'string') {
            const s = v.trim();
            // Accepter aussi directement le format interne ISO (YYYY-MM-DD)
            const mISO = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
            if (mISO) {
                const yyyy = mISO[1];
                const mm = mISO[2];
                const dd = mISO[3];
                const candidate = `${yyyy}-${mm}-${dd}`;
                const testDate = new Date(candidate + 'T00:00:00Z');
                if (!isNaN(testDate.getTime())) return candidate;
                return '';
            }
            const mStrict = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
            if (!mStrict) return '';
            const dd = mStrict[1];
            const mm = mStrict[2];
            const yyyy = mStrict[3];
            const candidate = `${yyyy}-${mm}-${dd}`;
            const testDate = new Date(candidate + 'T00:00:00Z');
            if (isNaN(testDate.getTime())) return '';
            return candidate;
        }

        return '';
    }

    /**
     * Obtenir le schéma d'import pour un type — source unique, dérivée des classes quand possible.
     * Garantit que les modèles restent alignés avec les vues même si les champs changent.
     */
    getImportSchema(type) {
        if (type === 'associes' && typeof Associe !== 'undefined') {
            try {
                const empty = new Associe('', '', '', '', '', 0, 0, '', '', '', '', '', '', '', '', '', '', '', '', '', 0, '', 0, '', '', '', '', '', '', '', '', '', '', 0, 0, 0);
                const schema = empty.toJSON ? empty.toJSON() : empty;
                const exclude = ['associeLie', 'associeLiens', 'codeInterne'];
                const fields = Object.keys(schema).filter(k => !exclude.includes(k));
                const defaultLabels = {};
                fields.forEach(f => { defaultLabels[f] = this.generateReadableLabel(f).replace(/\s+/g, ' '); });
                const defaultValues = {};
                fields.forEach(f => { defaultValues[f] = schema[f] ?? ''; });
                return { fields, defaultLabels, defaultValues, exampleObject: schema };
            } catch (e) {
                console.warn('Associe schema fallback:', e);
            }
        }
        const builtin = IMPORT_SCHEMAS[type];
        if (builtin) {
            const exampleObject = {};
            builtin.fields.forEach(f => { exampleObject[f] = builtin.defaultValues[f] ?? ''; });
            return { ...builtin, exampleObject };
        }
        return null;
    }

    /**
     * Fusionner le schéma avec les champs existants dans les données — détecte les nouveaux champs des vues.
     */
    mergeSchemaWithExistingData(schema, type) {
        const admin = typeof dataManager !== 'undefined' ? dataManager.getCurrentAdministrateur() : null;
        if (!admin?.societe) return schema;
        const exercice = admin.societe.getExerciceActif();
        if (!exercice?.juridique) return schema;
        let samples = [];
        if (type === 'etablissements') {
            samples = [...(exercice.juridique.etablissementsSecondaires || []), ...(exercice.juridique.etablissementsEnAttente || [])];
        } else if (type === 'filiales' || type === 'participations') {
            samples = [...(exercice.juridique.participations || []), ...(exercice.juridique.participationsEnAttente || [])];
        } else if (type === 'associes') {
            const associes = [...(exercice.juridique.associes || []), ...(exercice.juridique.associesEnAttente || [])];
            samples = associes.map(a => typeof a?.toJSON === 'function' ? a.toJSON() : a);
        } else if (type === 'utilisateurs') {
            samples = [...(exercice.juridique.utilisateursEnAttente || []), ...(exercice.juridique.utilisateurs || [])];
        }
        const existingFields = new Set(schema.fields);
        const newLabels = { ...schema.defaultLabels };
        const newValues = { ...schema.defaultValues };
        samples.forEach(obj => {
            Object.keys(obj || {}).filter(k => !k.startsWith('_') && typeof obj[k] !== 'function').forEach(k => {
                if (!existingFields.has(k)) {
                    existingFields.add(k);
                    newLabels[k] = newLabels[k] || this.generateReadableLabel(k);
                    if (newValues[k] === undefined) newValues[k] = obj[k] ?? '';
                }
            });
        });
        const fields = Array.from(existingFields);
        const exampleObject = {};
        fields.forEach(f => { exampleObject[f] = newValues[f] ?? schema.exampleObject?.[f] ?? ''; });
        return { fields, defaultLabels: newLabels, defaultValues: newValues, exampleObject };
    }

    /**
     * Migrer les données importées (en attente) pour qu'elles aient tous les champs du schéma actuel.
     * À appeler au chargement ou après restauration des données.
     */
    migrateImportDataInExercice(exercice) {
        if (!exercice?.juridique) return;
        const types = [
            { key: 'associesEnAttente', type: 'associes' },
            { key: 'etablissementsEnAttente', type: 'etablissements' },
            { key: 'participationsEnAttente', type: 'filiales' }
        ];
        types.forEach(({ key, type }) => {
            const arr = exercice.juridique[key];
            if (!Array.isArray(arr)) return;
            const schema = this.getImportSchema(type);
            if (!schema) return;
            arr.forEach(item => {
                schema.fields.forEach(field => {
                    if (item[field] === undefined) {
                        item[field] = schema.defaultValues?.[field] ?? (typeof schema.exampleObject?.[field] === 'number' ? 0 : '');
                    }
                });
            });
        });
    }

    /**
     * Vérifier si SheetJS est disponible
     */
    checkSheetJS() {
        if (typeof XLSX === 'undefined') {
            console.error('❌ SheetJS (XLSX) n\'est pas chargé');
            return false;
        }
        return true;
    }

    /**
     * Générer le HTML de la vue Import Excel
     */
    generateImportViewHTML() {
        return `
            <!-- En-tête géré par addModernHeaderToView (dashboard.js) -->

            <!-- Télécharger les modèles -->
            <div class="card" style="margin-bottom: 32px; border: none; border-radius: 20px; overflow: hidden; box-shadow: 0 4px 20px rgba(0, 0, 0, 0.08); background: linear-gradient(135deg, #ffffff 0%, #f8fafc 100%); position: relative;">
                <!-- Barre de progression -->
                <div style="position: absolute; top: 0; left: 0; right: 0; height: 6px; background: linear-gradient(90deg, #10b981 0%, #059669 100%);"></div>
                
                <div class="card-header" style="background: linear-gradient(135deg, rgba(16, 185, 129, 0.08) 0%, rgba(5, 150, 105, 0.08) 100%); padding: 24px; border-bottom: 1px solid rgba(16, 185, 129, 0.1);">
                    <div style="display: flex; align-items: center; gap: 16px;">
                        <div style="width: 56px; height: 56px; background: linear-gradient(135deg, #10b981 0%, #059669 100%); border-radius: 14px; display: flex; align-items: center; justify-content: center; font-size: 28px; box-shadow: 0 8px 16px rgba(16, 185, 129, 0.3);">
                            📋
                        </div>
                        <div>
                            <h4 style="margin: 0 0 4px 0; font-size: 20px; font-weight: 700; color: var(--text-primary);">
                                Télécharger les Modèles Excel
                            </h4>
                            <p style="margin: 0; font-size: 13px; color: var(--text-secondary);">
                                Modèles pré-formatés prêts à l'emploi
                            </p>
                        </div>
                    </div>
                </div>
                <div class="card-body" style="padding: 32px;">
                    <p style="color: var(--text-secondary); margin-bottom: 24px; font-size: 14px; line-height: 1.7; padding: 16px; background: rgba(16, 185, 129, 0.05); border-radius: 12px; border-left: 4px solid #10b981;">
                        💡 <strong>Astuce :</strong> Téléchargez les modèles Excel, remplissez-les avec vos données, puis importez-les pour synchroniser automatiquement.
                    </p>
                    <div style="background: linear-gradient(135deg, rgba(59, 130, 246, 0.08) 0%, rgba(37, 99, 235, 0.08) 100%); padding: 16px; border-radius: 12px; border-left: 4px solid #3b82f6; margin-bottom: 20px;">
                        <div style="display: flex; align-items: start; gap: 12px;">
                            <div style="font-size: 24px; flex-shrink: 0;">⚡</div>
                            <div style="flex: 1;">
                                <div style="font-weight: 700; color: #3b82f6; margin-bottom: 6px; font-size: 14px;">Actualisation Automatique</div>
                                <div style="font-size: 12px; color: var(--text-secondary); line-height: 1.6;">
                                    Les modèles Excel s'actualisent automatiquement ! Si un nouveau champ est ajouté à une vue (Juridique, Social, Fiscal, Associés, Établissements, Filiales), il sera automatiquement inclus dans le modèle lors du prochain téléchargement.
                                </div>
                            </div>
                        </div>
                    </div>
                    <div style="overflow-x: auto; border: 2px solid #64748b; border-radius: 12px;">
                        <table style="width: 100%; border-collapse: collapse; font-size: 14px;">
                            <thead>
                                <tr>
                                    <th style="padding: 12px 14px; border: 1px solid #94a3b8; background: #e2e8f0; font-weight: 600; width: 56px; text-align: center;">Icône</th>
                                    <th style="padding: 12px 14px; border: 1px solid #94a3b8; background: #e2e8f0; font-weight: 600;">Modèle</th>
                                    <th style="padding: 12px 14px; border: 1px solid #94a3b8; background: #e2e8f0; font-weight: 600;">Description</th>
                                    <th style="padding: 12px 14px; border: 1px solid #94a3b8; background: #e2e8f0; font-weight: 600; width: 140px; text-align: center;">Action</th>
                                </tr>
                            </thead>
                            <tbody>
                                <tr style="transition: background 0.2s; background: rgba(99, 102, 241, 0.04);" onmouseover="this.style.background='rgba(99, 102, 241, 0.1)'" onmouseout="this.style.background='rgba(99, 102, 241, 0.04)'">
                                    <td style="padding: 14px 16px; border: 1px solid #94a3b8; font-size: 28px; text-align: center;">🏢</td>
                                    <td style="padding: 14px 16px; border: 1px solid #94a3b8; font-weight: 600;">Modèle Sociétés</td>
                                    <td style="padding: 14px 16px; border: 1px solid #94a3b8; color: var(--text-secondary); font-size: 13px;">Importer une liste de sociétés (pour “Choisir la société”)</td>
                                    <td style="padding: 14px 16px; border: 1px solid #94a3b8; text-align: center;"><button type="button" class="btn btn-outline btn-sm" onclick="excelImportManager.downloadTemplate('societes')" style="padding: 8px 16px;">Télécharger →</button></td>
                                </tr>
                                <tr style="transition: background 0.2s;" onmouseover="this.style.background='rgba(16, 185, 129, 0.06)'" onmouseout="this.style.background=''">
                                    <td style="padding: 14px 16px; border: 1px solid #94a3b8; font-size: 28px; text-align: center;">🏢</td>
                                    <td style="padding: 14px 16px; border: 1px solid #94a3b8; font-weight: 600;">Modèle Établissements</td>
                                    <td style="padding: 14px 16px; border: 1px solid #94a3b8; color: var(--text-secondary); font-size: 13px;">Télécharger le modèle Excel établissements</td>
                                    <td style="padding: 14px 16px; border: 1px solid #94a3b8; text-align: center;"><button type="button" class="btn btn-outline btn-sm" onclick="excelImportManager.downloadTemplate('etablissements')" style="padding: 8px 16px;">Télécharger →</button></td>
                                </tr>
                                <tr style="transition: background 0.2s;" onmouseover="this.style.background='rgba(16, 185, 129, 0.06)'" onmouseout="this.style.background=''">
                                    <td style="padding: 14px 16px; border: 1px solid #94a3b8; font-size: 28px; text-align: center;">🏛️</td>
                                    <td style="padding: 14px 16px; border: 1px solid #94a3b8; font-weight: 600;">Modèle Filiales & Participations</td>
                                    <td style="padding: 14px 16px; border: 1px solid #94a3b8; color: var(--text-secondary); font-size: 13px;">Télécharger le modèle Excel filiales</td>
                                    <td style="padding: 14px 16px; border: 1px solid #94a3b8; text-align: center;"><button type="button" class="btn btn-outline btn-sm" onclick="excelImportManager.downloadTemplate('filiales')" style="padding: 8px 16px;">Télécharger →</button></td>
                                </tr>
                                <tr style="transition: background 0.2s;" onmouseover="this.style.background='rgba(16, 185, 129, 0.06)'" onmouseout="this.style.background=''">
                                    <td style="padding: 14px 16px; border: 1px solid #94a3b8; font-size: 28px; text-align: center;">👤</td>
                                    <td style="padding: 14px 16px; border: 1px solid #94a3b8; font-weight: 600;">Modèle Associés</td>
                                    <td style="padding: 14px 16px; border: 1px solid #94a3b8; color: var(--text-secondary); font-size: 13px;">Télécharger le modèle Excel associés</td>
                                    <td style="padding: 14px 16px; border: 1px solid #94a3b8; text-align: center;"><button type="button" class="btn btn-outline btn-sm" onclick="excelImportManager.downloadTemplate('associes')" style="padding: 8px 16px;">Télécharger →</button></td>
                                </tr>
                                <tr style="transition: background 0.2s;" onmouseover="this.style.background='rgba(16, 185, 129, 0.06)'" onmouseout="this.style.background=''">
                                    <td style="padding: 14px 16px; border: 1px solid #94a3b8; font-size: 28px; text-align: center;">👥</td>
                                    <td style="padding: 14px 16px; border: 1px solid #94a3b8; font-weight: 600;">Modèle Utilisateurs</td>
                                    <td style="padding: 14px 16px; border: 1px solid #94a3b8; color: var(--text-secondary); font-size: 13px;">Télécharger le modèle Excel utilisateurs</td>
                                    <td style="padding: 14px 16px; border: 1px solid #94a3b8; text-align: center;"><button type="button" class="btn btn-outline btn-sm" onclick="excelImportManager.downloadTemplate('utilisateurs')" style="padding: 8px 16px;">Télécharger →</button></td>
                                </tr>
                                <tr style="transition: background 0.2s; background: rgba(99, 102, 241, 0.04);" onmouseover="this.style.background='rgba(99, 102, 241, 0.1)'" onmouseout="this.style.background='rgba(99, 102, 241, 0.04)'">
                                    <td style="padding: 14px 16px; border: 1px solid #94a3b8; font-size: 28px; text-align: center;">📦</td>
                                    <td style="padding: 14px 16px; border: 1px solid #94a3b8; font-weight: 600;">Modèle complet – Tous les champs</td>
                                    <td style="padding: 14px 16px; border: 1px solid #94a3b8; color: var(--text-secondary); font-size: 13px;">Associés + Établissements + Filiales + Utilisateurs</td>
                                    <td style="padding: 14px 16px; border: 1px solid #94a3b8; text-align: center;"><button type="button" class="btn btn-outline btn-sm" onclick="excelImportManager.downloadTemplate('complet')" style="padding: 8px 16px;">Télécharger →</button></td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>

            <!-- Zone d'import -->
            <div class="card" style="margin-bottom: 32px; border: none; border-radius: 20px; overflow: hidden; box-shadow: 0 4px 20px rgba(0, 0, 0, 0.08); background: linear-gradient(135deg, #ffffff 0%, #f8fafc 100%); position: relative;">
                <!-- Barre de progression -->
                <div style="position: absolute; top: 0; left: 0; right: 0; height: 6px; background: linear-gradient(90deg, #3b82f6 0%, #2563eb 100%);"></div>
                
                <div class="card-header" style="background: linear-gradient(135deg, rgba(59, 130, 246, 0.08) 0%, rgba(37, 99, 235, 0.08) 100%); padding: 24px; border-bottom: 1px solid rgba(59, 130, 246, 0.1);">
                    <div style="display: flex; align-items: center; gap: 16px;">
                        <div style="width: 56px; height: 56px; background: linear-gradient(135deg, #3b82f6 0%, #2563eb 100%); border-radius: 14px; display: flex; align-items: center; justify-content: center; font-size: 28px; box-shadow: 0 8px 16px rgba(59, 130, 246, 0.3);">
                            📤
                        </div>
                        <div>
                            <h4 style="margin: 0 0 4px 0; font-size: 20px; font-weight: 700; color: var(--text-primary);">
                                Importer un Fichier Excel
                            </h4>
                            <p style="margin: 0; font-size: 13px; color: var(--text-secondary);">
                                Sélectionnez votre fichier et synchronisez vos données
                            </p>
                        </div>
                    </div>
                </div>
                <div class="card-body" style="padding: 32px;">
                    <div style="display: grid; gap: 24px;">
                        <div>
                            <label style="display: flex; align-items: center; gap: 8px; margin-bottom: 10px; font-weight: 600; font-size: 14px; color: var(--text-primary);">
                                <span>📊</span>
                                <span>Type de données</span>
                                <span style="color: #ef4444; font-weight: 700; font-size: 16px; margin-left: 4px;">*</span>
                            </label>
                            <select id="importType" class="form-select" style="width: 100%;">
                                <option value="">Sélectionner le type de données...</option>
                                <option value="complet">📦 Tous les champs (Associés, Établissements, Filiales, Utilisateurs)</option>
                                <option value="societes">🏢 Sociétés (liste)</option>
                                <option value="etablissements">🏢 Établissements</option>
                                <option value="filiales">🏛️ Filiales & Participations</option>
                                <option value="associes">👤 Associés</option>
                                <option value="utilisateurs">👥 Utilisateurs Ma Société</option>
                            </select>
                        </div>
                        <div>
                            <label style="display: flex; align-items: center; gap: 8px; margin-bottom: 10px; font-weight: 600; font-size: 14px; color: var(--text-primary);">
                                <span>📁</span>
                                <span>Fichier Excel</span>
                                <span style="color: #ef4444; font-weight: 700; font-size: 16px; margin-left: 4px;">*</span>
                            </label>
                            <div id="excelFileDropzone" role="button" tabindex="0"
                                 style="width: 100%; padding: 18px 18px; border: 2px dashed rgba(37,99,235,0.35); border-radius: 14px; background: rgba(37,99,235,0.04); cursor: pointer; transition: all 0.15s ease; display:flex; align-items:center; justify-content:space-between; gap: 14px; box-sizing:border-box;">
                                <div style="display:flex; align-items:flex-start; gap: 12px;">
                                    <div style="width: 40px; height: 40px; border-radius: 12px; background: rgba(37,99,235,0.10); display:flex; align-items:center; justify-content:center; font-size: 20px;">📄</div>
                                    <div>
                                        <div style="font-weight: 800; color: var(--text-primary); font-size: 14px; margin-bottom: 2px;">Cliquer ou déposer un fichier</div>
                                        <div style="font-size: 12px; color: var(--text-secondary);">Accepté : .xlsx ou .xls</div>
                                    </div>
                                </div>
                                <div style="font-size: 12px; color: var(--text-secondary); font-weight: 700; white-space:nowrap;">Choisir…</div>
                            </div>
                            <input type="file" id="excelFileInput" accept=".xlsx,.xls" class="form-input" style="display:none;">
                            <div id="excelFileStatusBanner" class="excel-file-status-banner excel-file-status-banner--empty" role="status" aria-live="polite" style="margin-top: 14px; padding: 16px 18px; border-radius: 14px; border: 2px dashed rgba(245, 158, 11, 0.65); background: linear-gradient(135deg, rgba(254, 243, 199, 0.95) 0%, rgba(253, 230, 138, 0.5) 100%); box-shadow: inset 0 1px 0 rgba(255,255,255,0.8); display: flex; align-items: center; justify-content: space-between; gap: 14px; flex-wrap: wrap;">
                                <div style="display: flex; align-items: center; gap: 14px; min-width: 0; flex: 1;">
                                    <span id="excelFileStatusIcon" style="font-size: 32px; line-height: 1; flex-shrink: 0;" aria-hidden="true">📭</span>
                                    <div style="min-width: 0;">
                                        <div id="excelFileStatusLabel" style="font-size: 11px; font-weight: 800; color: #b45309; text-transform: uppercase; letter-spacing: 0.06em; margin-bottom: 6px;">Aucun fichier</div>
                                        <span id="excelFileSelectedName" style="display: block; font-weight: 800; font-size: 17px; line-height: 1.35; color: #92400e; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: min(100%, 420px);">Aucun fichier sélectionné</span>
                                        <span id="excelFileSelectedSize" style="display: block; margin-top: 4px; font-size: 13px; font-weight: 600; font-family: ui-monospace, monospace; color: #78716c;"></span>
                                    </div>
                                </div>
                                <button type="button" id="excelFileClearBtn" class="btn btn-outline btn-sm" style="display:none; padding: 8px 14px; flex-shrink: 0;">Effacer</button>
                            </div>
                        </div>
                        <div style="background: linear-gradient(135deg, #ecfdf5 0%, #d1fae5 100%); padding: 20px; border-radius: 16px; border-left: 4px solid #10b981; box-shadow: 0 2px 8px rgba(16, 185, 129, 0.15);">
                            <div style="display: flex; align-items: start; gap: 12px;">
                                <div style="font-size: 24px; flex-shrink: 0;">ℹ️</div>
                                <div style="flex: 1;">
                                    <div style="font-weight: 700; color: #059669; margin-bottom: 6px; font-size: 15px;">Mode Ajout / Mise à jour</div>
                                    <div style="font-size: 13px; color: #047857; line-height: 1.6;">
                                        Les données existantes sont conservées. L'import ajoute les nouvelles lignes et met à jour les lignes correspondantes (SIRET, société ou nom/prénom). Aucune donnée n'est supprimée.
                                    </div>
                                </div>
                            </div>
                        </div>
                        <div style="display: flex; flex-wrap: wrap; gap: 12px;">
                            <button type="button" class="btn btn-outline" onclick="excelImportManager.previewImport()" 
                                    style="display: flex; align-items: center; gap: 10px; padding: 14px 24px; border-radius: 12px; font-weight: 600; font-size: 15px; border: 2px solid #10b981; color: #059669; background: transparent; transition: all 0.3s ease;"
                                    onmouseover="this.style.background='rgba(16, 185, 129, 0.1)';"
                                    onmouseout="this.style.background='transparent';">
                                <span style="font-size: 18px;">👁️</span>
                                <span>Prévisualiser les données</span>
                            </button>
                            <button type="button" class="btn btn-primary" onclick="excelImportManager.importExcel()" 
                                    style="display: flex; align-items: center; gap: 12px; justify-content: center; padding: 16px 32px; border-radius: 12px; font-weight: 700; font-size: 16px; background: linear-gradient(135deg, #3b82f6 0%, #2563eb 100%); box-shadow: 0 4px 16px rgba(59, 130, 246, 0.4); transition: all 0.3s ease; border: none;"
                                    onmouseover="this.style.transform='translateY(-2px)'; this.style.boxShadow='0 6px 24px rgba(59, 130, 246, 0.5)';"
                                    onmouseout="this.style.transform='translateY(0)'; this.style.boxShadow='0 4px 16px rgba(59, 130, 246, 0.4)';">
                                <span style="font-size: 20px;">📥</span>
                                <span>Importer et Synchroniser</span>
                            </button>
                        </div>
                    </div>
                </div>
            </div>

            <!-- Aperçu des données à importer -->
            <div id="importPreviewSection" class="card" style="margin-bottom: 32px; border: none; border-radius: 20px; overflow: hidden; box-shadow: 0 4px 20px rgba(0, 0, 0, 0.08); background: linear-gradient(135deg, #ffffff 0%, #f8fafc 100%); position: relative; display: none;">
                <div style="position: absolute; top: 0; left: 0; right: 0; height: 6px; background: linear-gradient(90deg, #10b981 0%, #059669 100%);"></div>
                <div class="card-header" style="background: linear-gradient(135deg, rgba(16, 185, 129, 0.08) 0%, rgba(5, 150, 105, 0.08) 100%); padding: 24px; border-bottom: 1px solid rgba(16, 185, 129, 0.1);">
                    <div style="display: flex; align-items: center; gap: 16px;">
                        <div style="width: 56px; height: 56px; background: linear-gradient(135deg, #10b981 0%, #059669 100%); border-radius: 14px; display: flex; align-items: center; justify-content: center; font-size: 28px; box-shadow: 0 8px 16px rgba(16, 185, 129, 0.3);">
                            👁️
                        </div>
                        <div>
                            <h4 style="margin: 0 0 4px 0; font-size: 20px; font-weight: 700; color: var(--text-primary);">
                                Aperçu des données à importer
                            </h4>
                            <p style="margin: 0; font-size: 13px; color: var(--text-secondary);">
                                Vérifiez les données avant de confirmer l'import
                            </p>
                        </div>
                    </div>
                </div>
                <div class="card-body" style="padding: 24px;">
                    <div id="importPreviewContainer">
                        <p style="color: var(--text-secondary); margin: 0; font-size: 14px;">Cliquez sur « Prévisualiser les données » après avoir sélectionné un fichier et un type.</p>
                    </div>
                </div>
            </div>

            <!-- Historique des imports -->
            <div class="card" style="border: none; border-radius: 20px; overflow: hidden; box-shadow: 0 4px 20px rgba(0, 0, 0, 0.08); background: linear-gradient(135deg, #ffffff 0%, #f8fafc 100%); position: relative;">
                <!-- Barre de progression -->
                <div style="position: absolute; top: 0; left: 0; right: 0; height: 6px; background: linear-gradient(90deg, #8b5cf6 0%, #7c3aed 100%);"></div>
                
                <div class="card-header" style="background: linear-gradient(135deg, rgba(139, 92, 246, 0.08) 0%, rgba(124, 58, 237, 0.08) 100%); padding: 24px; border-bottom: 1px solid rgba(139, 92, 246, 0.1);">
                    <div style="display: flex; align-items: center; gap: 16px;">
                        <div style="width: 56px; height: 56px; background: linear-gradient(135deg, #8b5cf6 0%, #7c3aed 100%); border-radius: 14px; display: flex; align-items: center; justify-content: center; font-size: 28px; box-shadow: 0 8px 16px rgba(139, 92, 246, 0.3);">
                            📜
                        </div>
                        <div>
                            <h4 style="margin: 0 0 4px 0; font-size: 20px; font-weight: 700; color: var(--text-primary);">
                                Historique des Imports
                            </h4>
                            <p style="margin: 0; font-size: 13px; color: var(--text-secondary);">
                                Consultez l'historique de vos imports précédents
                            </p>
                        </div>
                    </div>
                </div>
                <div class="card-body" style="padding: 32px;">
                    <div id="importHistory">
                        ${this.generateImportHistory()}
                    </div>
                </div>
            </div>
        `;
    }

    /**
     * Générer l'historique des imports
     */
    generateImportHistory() {
        const history = this.getImportHistory();
        
        if (history.length === 0) {
            return `
                <div style="text-align: center; padding: 60px 20px; background: linear-gradient(135deg, #f8fafc 0%, #f1f5f9 100%); border-radius: 16px; border: 2px dashed #cbd5e1;">
                    <div style="font-size: 64px; margin-bottom: 20px; filter: grayscale(0.3);">📜</div>
                    <h5 style="margin: 0 0 8px 0; font-size: 18px; font-weight: 600; color: var(--text-primary);">Aucun import effectué</h5>
                    <p style="margin: 0; color: var(--text-secondary); font-size: 14px;">Votre historique d'imports apparaîtra ici</p>
                </div>
            `;
        }

        return `
            <div id="importHistoryToolbar" style="display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin-bottom: 8px; padding: 14px 16px; background: linear-gradient(135deg, #faf5ff 0%, #f3e8ff 100%); border-radius: 14px; border: 1px solid rgba(139, 92, 246, 0.2);">
                <span style="font-size: 13px; font-weight: 700; color: var(--text-primary); margin-right: 4px;">Sélection :</span>
                <button type="button" class="btn btn-outline btn-sm btn-history-select-all" style="padding: 8px 14px; font-size: 13px; border-radius: 10px;">Tout cocher</button>
                <button type="button" class="btn btn-outline btn-sm btn-history-select-none" style="padding: 8px 14px; font-size: 13px; border-radius: 10px;">Tout décocher</button>
                <button type="button" class="btn btn-outline btn-sm btn-history-delete-selected" disabled style="padding: 8px 14px; font-size: 13px; border-radius: 10px; border-color: #fecaca; color: #b91c1c;">Supprimer la sélection</button>
                <button type="button" class="btn btn-outline btn-sm btn-history-delete-all" style="padding: 8px 14px; font-size: 13px; border-radius: 10px; margin-left: auto; border-color: #fecaca; color: #dc2626;">Tout supprimer</button>
            </div>
            <div style="display: grid; gap: 16px;">
                ${history.map((item, index) => {
                    const entryId = String(item.id || `idx_${index}`).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
                    const typeVal = String(item.type || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
                    return `
                    <div class="import-history-entry" data-id="${entryId}" style="padding: 20px; background: linear-gradient(135deg, #ffffff 0%, #f8fafc 100%); border-radius: 16px; border-left: 4px solid #8b5cf6; box-shadow: 0 2px 8px rgba(0, 0, 0, 0.06); transition: all 0.3s ease;"
                         onmouseover="this.style.transform='translateX(4px)'; this.style.boxShadow='0 4px 12px rgba(0, 0, 0, 0.1)';"
                         onmouseout="this.style.transform='translateX(0)'; this.style.boxShadow='0 2px 8px rgba(0, 0, 0, 0.06)';">
                        <div style="display: flex; justify-content: space-between; align-items: start; flex-wrap: wrap; gap: 16px;">
                            <div style="flex: 1; min-width: 0;">
                                <div style="display: flex; align-items: center; gap: 12px; margin-bottom: 12px;">
                                    <label style="display: flex; align-items: center; cursor: pointer; flex-shrink: 0; margin: 0;" title="Sélectionner pour suppression groupée">
                                        <input type="checkbox" class="import-history-cb form-checkbox" data-id="${entryId}" aria-label="Sélectionner cette entrée" style="width: 18px; height: 18px; accent-color: #7c3aed; cursor: pointer;">
                                    </label>
                                    <div style="width: 40px; height: 40px; background: linear-gradient(135deg, #8b5cf6 0%, #7c3aed 100%); border-radius: 10px; display: flex; align-items: center; justify-content: center; font-size: 20px; box-shadow: 0 4px 12px rgba(139, 92, 246, 0.3); flex-shrink: 0;">
                                        ${item.type === 'complet' ? '📦' : item.type === 'societes' ? '🏢' : item.type === 'etablissements' ? '🏢' : item.type === 'filiales' ? '🏛️' : item.type === 'utilisateurs' ? '👥' : '👤'}
                                    </div>
                                    <div style="flex: 1; min-width: 0;">
                                        <div style="font-weight: 700; color: var(--text-primary); margin-bottom: 4px; font-size: 16px; word-break: break-word;">
                                            ${this.getTypeLabel(item.type)}
                                        </div>
                                        <div style="font-size: 13px; color: var(--text-secondary); word-break: break-all;">
                                            ${(item.filename || '(sans nom)').replace(/</g, '&lt;')}
                                        </div>
                                    </div>
                                </div>
                                <div style="display: flex; flex-wrap: wrap; gap: 16px; padding-top: 12px; border-top: 1px solid #e2e8f0;">
                                    <div style="display: flex; align-items: center; gap: 6px; font-size: 13px; color: var(--text-secondary);">
                                        <span style="font-size: 16px;">📅</span>
                                        <span>${item.timestamp ? new Date(item.timestamp).toLocaleString('fr-FR') : '-'}</span>
                                    </div>
                                    <div style="display: flex; align-items: center; gap: 6px; font-size: 13px; color: #10b981; font-weight: 600;">
                                        <span style="font-size: 16px;">✅</span>
                                        <span>${item.added || 0} ajouté(s)</span>
                                    </div>
                                    <div style="display: flex; align-items: center; gap: 6px; font-size: 13px; color: #3b82f6; font-weight: 600;">
                                        <span style="font-size: 16px;">🔄</span>
                                        <span>${item.updated || 0} modifié(s)</span>
                                    </div>
                                    <div style="display: flex; align-items: center; gap: 6px; font-size: 13px; color: #ef4444; font-weight: 600;">
                                        <span style="font-size: 16px;">🗑️</span>
                                        <span>${item.deleted || 0} supprimé(s)</span>
                                    </div>
                                </div>
                            </div>
                            <div style="display: flex; gap: 8px; flex-shrink: 0;">
                                <button type="button" class="btn btn-outline btn-sm btn-relancer-import" data-type="${typeVal}" 
                                    style="padding: 8px 14px; font-size: 13px; border-radius: 10px; white-space: nowrap;"
                                    title="Relancer un import du même type">
                                    🔄 Relancer
                                </button>
                                <button type="button" class="btn btn-outline btn-sm btn-delete-history" data-id="${entryId}" 
                                    style="padding: 8px 14px; font-size: 13px; border-radius: 10px; border-color: #fecaca; color: #dc2626; white-space: nowrap;"
                                    onmouseover="this.style.background='rgba(220, 38, 38, 0.08)';"
                                    onmouseout="this.style.background='transparent';"
                                    title="Supprimer de l'historique">
                                    🗑️ Supprimer
                                </button>
                            </div>
                        </div>
                    </div>
                `; }).join('')}
            </div>
        `;
    }

    /**
     * Obtenir le label d'un type
     */
    getTypeLabel(type) {
        const labels = {
            'etablissements': '🏢 Établissements',
            'filiales': '🏛️ Filiales & Participations',
            'associes': '👤 Associés',
            'utilisateurs': '👥 Utilisateurs Ma Société',
            'societes': '🏢 Sociétés',
            'complet': '📦 Tous les champs (Associés, Établissements, Filiales, Utilisateurs)'
        };
        return labels[type] || type;
    }

    /**
     * Récupérer automatiquement tous les champs disponibles pour un type
     * 
     * ✅ ACTUALISATION AUTOMATIQUE :
     * Cette fonction récupère dynamiquement les champs depuis :
     * 1. Les données existantes dans l'application (si disponibles)
     * 2. Les classes réelles (Associe, Juridique, Social, Fiscal)
     * 3. Les structures par défaut (fallback)
     * 
     * ⚡ AVANTAGE : Si un nouveau champ est ajouté à une vue, il sera automatiquement
     * inclus dans le modèle Excel lors du prochain téléchargement !
     * 
     * @param {string} type - Type de modèle : 'etablissements', 'filiales', 'associes', 'utilisateurs'
     * @returns {Object} - { headers: [], sampleData: [], fields: [] }
     * ✅ Schéma dérivé des classes + fusion avec données existantes = modèles toujours à jour
     */
    getFieldsForType(type) {
        const schema = this.getImportSchema(type);
        if (!schema) return { headers: [], sampleData: [], fields: [] };
        const merged = this.mergeSchemaWithExistingData(schema, type);
        const { fields, defaultLabels: fieldLabels, exampleObject } = merged;
        const excludeFields = ['id', 'toJSON', 'getNomComplet', 'getAdresseComplete', 'isActif', 'calculerPourcentage', 'isEmailValid', 'genererCodeInterne', 'nombreAssocies', 'nombreEtablissements', 'nombreParticipations', 'enableEtablissements', 'enableParticipations'];
        const filteredFields = fields.filter(key => !excludeFields.includes(key));
        const headers = filteredFields.map(f => fieldLabels[f] || this.generateReadableLabel(f));
        const sampleData = [filteredFields.map(f => {
            const v = exampleObject[f];
            // Pré-remplit systématiquement les dates (si vide) au format demandé.
            if (this.isDateFieldName(f)) {
                if (v === undefined || v === null || v === '') return '01/01/2026';
                // Cas déjà au format DD/MM/YYYY
                if (typeof v === 'string' && /^(\d{2})\/(\d{2})\/(\d{4})$/.test(v.trim())) return v.trim();
                // Cas au format YYYY-MM-DD
                if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v.trim())) {
                    return this.formatYYYYMMDDToDDMMYYYY(v.trim()) || '01/01/2026';
                }
                // Cas Date/serial Excel
                if (typeof v === 'number' || v instanceof Date) {
                    const yyyyMmDd = this.parseExcelDateToYYYYMMDD(v);
                    return this.formatYYYYMMDDToDDMMYYYY(yyyyMmDd) || '01/01/2026';
                }
                return '01/01/2026';
            }
            if (v === null || v === undefined) return '';
            if (typeof v === 'number') return v;
            if (typeof v === 'boolean') return v ? 'Oui' : 'Non';
            return String(v);
        })];
        return { headers, sampleData, fields: filteredFields };
    }

    /**
     * Générer les labels pour les champs (inclut automatiquement les nouveaux champs)
     */
    generateFieldLabels(exampleObject, defaultLabels = {}) {
        const labels = { ...defaultLabels };
        
        // Pour chaque champ de l'objet, si pas de label défini, en générer un automatiquement
        Object.keys(exampleObject).forEach(field => {
            if (!labels[field] && typeof exampleObject[field] !== 'function' && !field.startsWith('_')) {
                labels[field] = this.generateReadableLabel(field);
            }
        });
        
        return labels;
    }

    /**
     * Générer un label lisible depuis un nom de champ
     * Ex: "pourcentageCapital" -> "Pourcentage Capital"
     */
    generateReadableLabel(fieldName) {
        // Remplacer les underscores et camelCase par des espaces
        let label = fieldName
            .replace(/([A-Z])/g, ' $1') // Ajouter espace avant majuscules
            .replace(/_/g, ' ') // Remplacer underscores
            .replace(/\s+/g, ' ') // Normaliser espaces
            .trim();
        
        // Capitaliser la première lettre
        label = label.charAt(0).toUpperCase() + label.slice(1);
        
        // Ajouter des unités pour certains champs
        if (label.toLowerCase().includes('pourcent') || label.toLowerCase().includes('taux')) {
            label += ' (%)';
        } else if (label.toLowerCase().includes('montant') || label.toLowerCase().includes('capital') || label.toLowerCase().includes('salaire') || label.toLowerCase().includes('masse')) {
            label += ' (€)';
        } else if (label.toLowerCase().includes('nombre') || label.toLowerCase().includes('effectif') || label.toLowerCase().includes('kilometrage') || label.toLowerCase().includes('puissance') || label.toLowerCase().includes('cv')) {
            // Pas d'unité pour les nombres simples
        }
        
        return label;
    }

    /**
     * Télécharger un modèle Excel
     */
    downloadTemplate(type) {
        if (!this.checkSheetJS()) {
            alert('❌ La bibliothèque Excel n\'est pas chargée. Veuillez recharger la page.');
            return;
        }

        const workbook = XLSX.utils.book_new();

        if (type === 'complet') {
            // Modèle complet : une feuille par type (Associés, Établissements, Filiales, Utilisateurs)
            const types = ['associes', 'etablissements', 'filiales', 'utilisateurs'];
            for (const t of types) {
                const fieldsData = this.getFieldsForType(t);
                if (!fieldsData || !fieldsData.headers || fieldsData.headers.length === 0) continue;
                const sheetName = COMPLET_SHEET_NAMES[t] || t;
                const wsData = [fieldsData.headers, ...(fieldsData.sampleData || [])];
                const worksheet = XLSX.utils.aoa_to_sheet(wsData);
                worksheet['!cols'] = fieldsData.headers.map(() => ({ wch: 20 }));
                XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);
            }
            const filename = `Modele_Complet_Tous_Champs_${new Date().toISOString().split('T')[0]}.xlsx`;
            XLSX.writeFile(workbook, filename);
            console.log('✅ Modèle complet (tous champs) téléchargé');
            return;
        }

        let sheetName;
        let headers, sampleData;

        // Récupérer automatiquement tous les champs
        const fieldsData = this.getFieldsForType(type);
        if (!fieldsData || !fieldsData.headers || fieldsData.headers.length === 0) {
            alert('Type de modèle non reconnu');
            return;
        }

        headers = fieldsData.headers;
        sampleData = fieldsData.sampleData;

        // Définir le nom de la feuille
        switch (type) {
            case 'etablissements':
                sheetName = 'Établissements';
                break;
            case 'societes':
                sheetName = 'Sociétés';
                break;
            case 'filiales':
            case 'participations':
                sheetName = 'Filiales_Participations';
                break;
            case 'associes':
                sheetName = 'Associés';
                break;
            default:
                sheetName = 'Données';
        }

        // Créer la feuille avec les données
        const wsData = [headers, ...sampleData];
        const worksheet = XLSX.utils.aoa_to_sheet(wsData);

        // Ajuster la largeur des colonnes
        const colWidths = headers.map(() => ({ wch: 20 }));
        worksheet['!cols'] = colWidths;

        // Ajouter la feuille au workbook
        XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);

        // Télécharger
        const filename = `Modele_${this.getTypeLabel(type).replace(/[^a-zA-Z0-9]/g, '_')}_${new Date().toISOString().split('T')[0]}.xlsx`;
        XLSX.writeFile(workbook, filename);

        console.log(`✅ Modèle ${type} téléchargé`);
    }

    /**
     * Importer un fichier Excel
     */
    async importExcel() {
        if (!this.checkSheetJS()) {
            alert('❌ La bibliothèque Excel n\'est pas chargée. Veuillez recharger la page.');
            return;
        }

        const fileInput = document.getElementById('excelFileInput');
        const importType = document.getElementById('importType')?.value;

        if (!fileInput || !fileInput.files || fileInput.files.length === 0) {
            alert('Veuillez sélectionner un fichier Excel');
            return;
        }

        if (!importType) {
            alert('Veuillez sélectionner le type de données à importer');
            return;
        }

        const file = fileInput.files[0];
        
        try {
            let result;
            if (importType === 'complet') {
                const multi = await this.readExcelFileMultiSheet(file);
                const results = {};
                if (multi.associes.length > 0) results.associes = await this.importAssocies(multi.associes);
                else results.associes = { added: 0, updated: 0, deleted: 0, duplicatesSkipped: 0, identicalSkipped: 0 };
                if (multi.etablissements.length > 0) results.etablissements = await this.importEtablissements(multi.etablissements);
                else results.etablissements = { added: 0, updated: 0, deleted: 0, duplicatesSkipped: 0, identicalSkipped: 0 };
                if (multi.filiales.length > 0) results.filiales = await this.importFiliales(multi.filiales);
                else results.filiales = { added: 0, updated: 0, deleted: 0, duplicatesSkipped: 0, identicalSkipped: 0 };
                if (multi.utilisateurs.length > 0) results.utilisateurs = await this.importUtilisateurs(multi.utilisateurs);
                else results.utilisateurs = { added: 0, updated: 0, deleted: 0, duplicatesSkipped: 0, identicalSkipped: 0 };
                result = {
                    added: (results.associes.added || 0) + (results.etablissements.added || 0) + (results.filiales.added || 0) + (results.utilisateurs.added || 0),
                    updated: (results.associes.updated || 0) + (results.etablissements.updated || 0) + (results.filiales.updated || 0) + (results.utilisateurs.updated || 0),
                    deleted: (results.associes.deleted || 0) + (results.etablissements.deleted || 0) + (results.filiales.deleted || 0) + (results.utilisateurs.deleted || 0),
                    duplicatesSkipped: (results.associes.duplicatesSkipped || 0) + (results.etablissements.duplicatesSkipped || 0) + (results.filiales.duplicatesSkipped || 0) + (results.utilisateurs.duplicatesSkipped || 0),
                    identicalSkipped: (results.associes.identicalSkipped || 0) + (results.etablissements.identicalSkipped || 0) + (results.filiales.identicalSkipped || 0) + (results.utilisateurs.identicalSkipped || 0),
                    byType: results
                };
            } else {
                const data = await this.readExcelFile(file);
                switch (importType) {
                    case 'societes':
                        result = await this.importSocietes(data);
                        break;
                    case 'etablissements':
                        result = await this.importEtablissements(data);
                        break;
                    case 'filiales':
                    case 'participations':
                        result = await this.importFiliales(data);
                        break;
                    case 'associes':
                        result = await this.importAssocies(data);
                        break;
                    case 'utilisateurs':
                        result = await this.importUtilisateurs(data);
                        break;
                    default:
                        throw new Error('Type d\'import non reconnu');
                }
            }

            // Enregistrer dans l'historique (ignoré si identique au précédent : même fichier + mêmes données)
            const fileHash = await this.computeExcelFileContentHash(file);
            this.saveImportHistory({
                id: `imp_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`,
                type: importType,
                filename: file.name,
                fileSize: typeof file.size === 'number' ? file.size : undefined,
                fileHash,
                timestamp: new Date().toISOString(),
                added: result.added || 0,
                updated: result.updated || 0,
                deleted: result.deleted || 0,
                duplicatesSkipped: result.duplicatesSkipped || 0
            });

            // Persister les données et synchroniser la référence globale pour que les vues affichent les données importées
            if (typeof dataManager !== 'undefined' && typeof dataManager.saveToLocalStorage === 'function') {
                dataManager.saveToLocalStorage();
            }
            if (typeof window !== 'undefined') {
                const freshAdmin = (typeof dataManager !== 'undefined' && dataManager.getCurrentAdministrateur)
                    ? dataManager.getCurrentAdministrateur()
                    : window.currentAdmin;
                window.currentAdmin = freshAdmin;
                try {
                    // Synchroniser aussi la variable globale utilisée dans dashboard.js
                    if (typeof currentAdmin !== 'undefined') currentAdmin = freshAdmin;
                } catch (_) {}
            }

            // Toujours ouvrir « Imports en attente » après un import réussi (tous les modèles passent par la file de confirmation).
            const viewToShow = 'importsEnAttente';
            if (typeof showView === 'function') {
                showView(viewToShow);
            } else if (typeof refreshCurrentView === 'function') {
                refreshCurrentView();
            } else {
                location.reload();
            }

            // Forcer le rafraîchissement des listes en attente après import
            // (avec retry car showView est asynchrone et le DOM peut ne pas être prêt immédiatement)
            const refreshEnAttente = () => {
                if (typeof window.refreshAllImportsEnAttente === 'function') window.refreshAllImportsEnAttente();
                if (typeof window.excelImportManager !== 'undefined' && typeof window.excelImportManager.refreshImportHistory === 'function') {
                    window.excelImportManager.refreshImportHistory();
                }
                if (typeof refreshImportsEnAttenteBadge === 'function') refreshImportsEnAttenteBadge();
            };
            const targetIds = ['importsEnAttenteView'];

            const runRefreshWhenReady = (attempt) => {
                refreshEnAttente();
                if (!targetIds.length) return;
                const isReady = targetIds.some((id) => !!document.getElementById(id));
                if (!isReady && attempt < 8) {
                    setTimeout(() => runRefreshWhenReady(attempt + 1), 200);
                }
            };
            setTimeout(() => runRefreshWhenReady(0), 120);

            // Afficher la fenêtre de succès (avec bouton "Voir en attente" pour associes/établissements/filiales/complet)
            this.showImportSuccessModal(result, importType);

        } catch (error) {
            console.error('❌ Erreur import:', error);
            alert(`❌ Erreur lors de l'import : ${error.message}`);
        }
    }

    /**
     * Prévisualiser les données du fichier Excel avant import (aperçu tableau)
     */
    async previewImport() {
        if (!this.checkSheetJS()) {
            alert('❌ La bibliothèque Excel n\'est pas chargée. Veuillez recharger la page.');
            return;
        }

        const fileInput = document.getElementById('excelFileInput');
        const importType = document.getElementById('importType')?.value;

        if (!fileInput || !fileInput.files || fileInput.files.length === 0) {
            alert('Veuillez sélectionner un fichier Excel');
            return;
        }

        if (!importType) {
            alert('Veuillez sélectionner le type de données à importer');
            return;
        }

        const container = document.getElementById('importPreviewContainer');
        const section = document.getElementById('importPreviewSection');
        if (!container || !section) return;

        try {
            container.innerHTML = '<div style="padding: 24px; text-align: center; color: var(--text-secondary); font-size: 14px;">⏳ Chargement de l\'aperçu...</div>';
            section.style.display = 'block';

            const file = fileInput.files[0];

            if (importType === 'complet') {
                const multi = await this.readExcelFileMultiSheet(file);
                const summaryRows = [];
                summaryRows.push(['Feuille', 'Lignes de données']);
                if (multi.associes.length > 0) summaryRows.push(['Associés', Math.max(0, multi.associes.length - 1)]);
                if (multi.etablissements.length > 0) summaryRows.push(['Établissements', Math.max(0, multi.etablissements.length - 1)]);
                if (multi.filiales.length > 0) summaryRows.push(['Filiales & Participations', Math.max(0, multi.filiales.length - 1)]);
                if (multi.utilisateurs.length > 0) summaryRows.push(['Utilisateurs', Math.max(0, multi.utilisateurs.length - 1)]);
                const total = summaryRows.slice(1).reduce((s, r) => s + (Number(r[1]) || 0), 0);
                const tableHeader = '<th style="padding: 12px; border: 1px solid var(--border-color); background: var(--bg-light); font-weight: 600; font-size: 13px; color: var(--text-primary); text-align: left;">Feuille</th><th style="padding: 12px; border: 1px solid var(--border-color); background: var(--bg-light); font-weight: 600; font-size: 13px; color: var(--text-primary); text-align: left;">Lignes</th>';
                const tableRows = summaryRows.map((r, i) => i === 0 ? '' : `<tr><td style="padding: 10px 12px; border: 1px solid var(--border-color); font-size: 13px;">${this.escapeHtml(r[0])}</td><td style="padding: 10px 12px; border: 1px solid var(--border-color); font-size: 13px;">${r[1]}</td></tr>`).join('');

                const MAX_DETAIL_ROWS = 15;
                const sheetLabels = { associes: '👤 Associés', etablissements: '🏢 Établissements', filiales: '🏛️ Filiales & Participations', utilisateurs: '👥 Utilisateurs' };
                let detailHtml = '';
                ['associes', 'etablissements', 'filiales', 'utilisateurs'].forEach(sheetKey => {
                    const sheetData = multi[sheetKey];
                    if (!sheetData || sheetData.length < 2) return;
                    const sheetHeaders = sheetData[0] || [];
                    const dataRows = sheetData.slice(1).filter(r => r && r.some(c => c !== undefined && c !== null && String(c).trim() !== ''));
                    const displayRows = dataRows.slice(0, MAX_DETAIL_ROWS);
                    const headerCells = ['<th style="padding: 10px 12px; border: 1px solid var(--border-color); background: #e2e8f0; font-weight: 600; font-size: 12px; color: var(--text-primary); text-align: left;">N°</th>'].concat(
                        sheetHeaders.map(h => `<th style="padding: 10px 12px; border: 1px solid var(--border-color); background: #e2e8f0; font-weight: 600; font-size: 12px; color: var(--text-primary); text-align: left; max-width: 140px; overflow: hidden; text-overflow: ellipsis;">${this.escapeHtml(String(h || ''))}</th>`)
                    ).join('');
                    const bodyRows = displayRows.map((row, idx) => {
                        const cells = [`<td style="padding: 8px 10px; border: 1px solid var(--border-color); font-size: 12px; color: #64748b; font-weight: 600;">${idx + 1}</td>`];
                        sheetHeaders.forEach((_, ci) => {
                            const v = row[ci];
                            let display = v === undefined || v === null ? '' : String(v);
                            if (display) {
                                const header = sheetHeaders[ci];
                                if (this.isDateFieldName(header)) {
                                    // Affiche en DD/MM/YYYY pour l'aperçu
                                    if (/^\d{4}-\d{2}-\d{2}$/.test(display.trim())) {
                                        display = this.formatYYYYMMDDToDDMMYYYY(display.trim()) || display;
                                    } else {
                                        const iso = this.parseExcelDateToYYYYMMDD(v);
                                        display = iso ? (this.formatYYYYMMDDToDDMMYYYY(iso) || display) : display;
                                    }
                                }
                            }
                            cells.push(`<td style="padding: 8px 10px; border: 1px solid var(--border-color); font-size: 12px; color: var(--text-primary); max-width: 140px; overflow: hidden; text-overflow: ellipsis;" title="${this.escapeHtml(display).replace(/"/g, '&quot;')}">${this.escapeHtml(display)}</td>`);
                        });
                        return '<tr>' + cells.join('') + '</tr>';
                    }).join('');
                    const moreNote = dataRows.length > MAX_DETAIL_ROWS ? `<p style="font-size: 12px; color: var(--text-secondary); margin: 6px 0 0 0;">Affichage des ${MAX_DETAIL_ROWS} premières lignes sur ${dataRows.length}.</p>` : '';
                    detailHtml += `
                        <div style="margin-top: 20px; padding: 16px; background: #f8fafc; border-radius: 12px; border: 1px solid #e2e8f0;">
                            <div style="font-weight: 700; color: var(--text-primary); margin-bottom: 10px; font-size: 14px;">${sheetLabels[sheetKey]} — détail des lignes</div>
                            <div style="overflow-x: auto; max-height: 280px; overflow-y: auto; border: 1px solid #e2e8f0; border-radius: 8px;">
                                <table style="width: 100%; border-collapse: collapse; font-size: 12px;">
                                    <thead><tr>${headerCells}</tr></thead>
                                    <tbody>${bodyRows || '<tr><td colspan="' + (sheetHeaders.length + 1) + '" style="padding: 16px; text-align: center; color: var(--text-secondary);">Aucune donnée</td></tr>'}</tbody>
                                </table>
                            </div>
                            ${moreNote}
                        </div>
                    `;
                });

                container.innerHTML = `
                    <div style="margin-bottom: 16px; display: flex; align-items: center; gap: 12px; flex-wrap: wrap;">
                        <span style="font-weight: 600; color: var(--text-primary); font-size: 15px;">${this.getTypeLabel(importType)}</span>
                        <span style="font-size: 13px; color: var(--text-secondary);">${file.name}</span>
                    </div>
                    <p style="font-size: 13px; color: var(--text-secondary); margin-bottom: 12px;">Ce fichier contient plusieurs feuilles. L'import synchronisera toutes les données en une fois.</p>
                    <table style="width: 100%; border-collapse: collapse;">
                        <thead><tr>${tableHeader}</tr></thead>
                        <tbody>${tableRows}</tbody>
                    </table>
                    <p style="font-size: 13px; color: var(--text-secondary); margin-top: 12px;"><strong>Total : ${total} ligne(s) à importer.</strong></p>
                    <div style="margin-top: 24px; padding-top: 20px; border-top: 1px solid #e2e8f0;">
                        <div style="font-weight: 700; color: var(--text-primary); margin-bottom: 12px; font-size: 15px;">📋 Détail des lignes par feuille</div>
                        ${detailHtml}
                    </div>
                `;
                section.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                return;
            }

            const data = await this.readExcelFile(file);

            const headers = data[0] || [];
            const rawRows = data.slice(1).filter(row => row && row.length > 0 && row.some(cell => cell !== undefined && cell !== null && String(cell).trim() !== ''));
            const MAX_PREVIEW_ROWS = 25;

            const parsedRows = [];
            for (let i = 0; i < Math.min(rawRows.length, MAX_PREVIEW_ROWS); i++) {
                const obj = this.mapExcelRowToObject(rawRows[i], headers, importType);
                if (obj && Object.keys(obj).length > 0) {
                    parsedRows.push(obj);
                }
            }

            const fieldLabels = this.getFieldLabelsForType(importType);
            let allKeys = [];
            const seen = new Set();
            parsedRows.forEach(row => {
                Object.keys(row).forEach(k => {
                    if (!seen.has(k)) {
                        seen.add(k);
                        allKeys.push(k);
                    }
                });
            });
            if (allKeys.length === 0 && headers.length > 0) {
                headers.forEach((h, i) => {
                    const k = (h !== undefined && h !== null && String(h).trim()) ? String(h).trim() : 'Col' + (i + 1);
                    allKeys.push(k);
                });
            }

            if (allKeys.length === 0 && headers.length > 0) {
                allKeys = headers.map((h, i) => (h !== undefined && h !== null && String(h).trim()) ? String(h).trim() : 'Col' + (i + 1));
            }

            const headerLabels = allKeys.map(k => fieldLabels[k] || k);
            const numColHeader = '<th style="padding: 12px 10px; border: 1px solid var(--border-color); background: var(--bg-light); font-weight: 600; font-size: 13px; color: var(--text-primary); text-align: center; width: 48px;">N°</th>';
            const tableHeader = numColHeader + allKeys.map((k, i) => `<th style="padding: 12px; border: 1px solid var(--border-color); background: var(--bg-light); font-weight: 600; font-size: 13px; color: var(--text-primary); text-align: left; white-space: nowrap;">${this.escapeHtml(headerLabels[i] || k)}</th>`).join('');

            let tableRows = '';
            if (parsedRows.length > 0) {
                tableRows = parsedRows.map((row, idx) => {
                    let cells = `<td style="padding: 10px; border: 1px solid var(--border-color); font-size: 13px; color: #64748b; font-weight: 600; text-align: center;">${idx + 1}</td>`;
                    allKeys.forEach(key => {
                        const val = row[key];
                        let display = val === undefined || val === null ? '' : String(val);
                        if (display && this.isDateFieldName(key)) {
                            if (/^\d{4}-\d{2}-\d{2}$/.test(display.trim())) {
                                display = this.formatYYYYMMDDToDDMMYYYY(display.trim()) || display;
                            }
                        }
                        cells += `<td style="padding: 10px 12px; border: 1px solid var(--border-color); font-size: 13px; color: var(--text-primary); max-width: 200px; overflow: hidden; text-overflow: ellipsis;" title="${this.escapeHtml(display).replace(/"/g, '&quot;')}">${this.escapeHtml(display)}</td>`;
                    });
                    return '<tr>' + cells + '</tr>';
                }).join('');
            } else {
                const displayRows = rawRows.slice(0, MAX_PREVIEW_ROWS);
                tableRows = displayRows.map((rawRow, idx) => {
                    let cells = `<td style="padding: 10px; border: 1px solid var(--border-color); font-size: 13px; color: #64748b; font-weight: 600; text-align: center;">${idx + 1}</td>`;
                    for (let c = 0; c < allKeys.length; c++) {
                        const key = allKeys[c];
                        let display = rawRow[c] !== undefined && rawRow[c] !== null ? String(rawRow[c]) : '';
                        if (display && this.isDateFieldName(key)) {
                            if (/^\d{4}-\d{2}-\d{2}$/.test(display.trim())) {
                                display = this.formatYYYYMMDDToDDMMYYYY(display.trim()) || display;
                            } else {
                                const iso = this.parseExcelDateToYYYYMMDD(rawRow[c]);
                                display = iso ? (this.formatYYYYMMDDToDDMMYYYY(iso) || display) : display;
                            }
                        }
                        cells += `<td style="padding: 10px 12px; border: 1px solid var(--border-color); font-size: 13px; color: var(--text-primary); max-width: 200px; overflow: hidden; text-overflow: ellipsis;" title="${this.escapeHtml(display).replace(/"/g, '&quot;')}">${this.escapeHtml(display)}</td>`;
                    }
                    return '<tr>' + cells + '</tr>';
                }).join('');
            }

            const totalCount = rawRows.length;
            const previewNote = totalCount > MAX_PREVIEW_ROWS
                ? `Affichage des ${MAX_PREVIEW_ROWS} premières lignes sur ${totalCount} au total.`
                : `${totalCount} ligne(s) à importer.`;
            const colCount = allKeys.length + 1;

            container.innerHTML = `
                <div style="margin-bottom: 16px; display: flex; align-items: center; gap: 12px; flex-wrap: wrap;">
                    <span style="font-weight: 600; color: var(--text-primary); font-size: 15px;">${this.getTypeLabel(importType)}</span>
                    <span style="font-size: 13px; color: var(--text-secondary);">${file.name}</span>
                    <span style="font-size: 13px; color: #059669; font-weight: 600;">${previewNote}</span>
                </div>
                <div style="overflow-x: auto; border: 1px solid var(--border-color); border-radius: 12px; max-height: 420px; overflow-y: auto;">
                    <table style="width: 100%; border-collapse: collapse; font-size: 13px;">
                        <thead><tr>${tableHeader}</tr></thead>
                        <tbody>${tableRows || '<tr><td colspan="' + colCount + '" style="padding: 24px; text-align: center; color: var(--text-secondary);">Aucune donnée à afficher</td></tr>'}</tbody>
                    </table>
                </div>
                <p style="margin-top: 16px; font-size: 13px; color: var(--text-secondary);">Si l'aperçu vous convient, cliquez sur <strong>Importer et Synchroniser</strong> ci-dessus pour lancer l'import.</p>
            `;

            section.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        } catch (error) {
            console.error('❌ Erreur aperçu:', error);
            container.innerHTML = `<div style="padding: 20px; background: #fef2f2; border: 1px solid #fecaca; border-radius: 12px; color: #b91c1c;"><strong>Erreur</strong> : ${this.escapeHtml(error.message)}</div>`;
            section.style.display = 'block';
        }
    }

    /**
     * Échapper le HTML pour affichage sécurisé
     */
    escapeHtml(text) {
        if (text == null) return '';
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    /**
     * Lire un fichier Excel
     */
    readExcelFile(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            
            reader.onload = (e) => {
                try {
                    const data = new Uint8Array(e.target.result);
                    const workbook = XLSX.read(data, { type: 'array' });
                    
                    // Prendre la première feuille
                    const firstSheetName = workbook.SheetNames[0];
                    const worksheet = workbook.Sheets[firstSheetName];
                    
                    // Convertir en JSON
                    const jsonData = XLSX.utils.sheet_to_json(worksheet, { 
                        header: 1,
                        defval: ''
                    });
                    
                    resolve(jsonData);
                } catch (error) {
                    reject(error);
                }
            };

            reader.onerror = () => reject(new Error('Erreur de lecture du fichier'));
            reader.readAsArrayBuffer(file);
        });
    }

    /**
     * Lire un fichier Excel multi-feuilles (modèle complet).
     * Retourne un objet { associes, etablissements, filiales, utilisateurs } où chaque valeur est un tableau [ligne1, ligne2, ...] (header en première ligne).
     * Les noms de feuilles reconnus : Associés, Établissements, Filiales_Participations, Utilisateurs (ou Données pour utilisateurs).
     */
    readExcelFileMultiSheet(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = (e) => {
                try {
                    const data = new Uint8Array(e.target.result);
                    const workbook = XLSX.read(data, { type: 'array' });
                    const out = { associes: [], etablissements: [], filiales: [], utilisateurs: [] };
                    const sheetToType = {
                        'Associés': 'associes',
                        'Établissements': 'etablissements',
                        'Filiales_Participations': 'filiales',
                        'Filiales Participations': 'filiales',
                        'Utilisateurs': 'utilisateurs',
                        'Données': 'utilisateurs'
                    };
                    (workbook.SheetNames || []).forEach(name => {
                        const type = sheetToType[name] || sheetToType[name.replace(/_/g, ' ')];
                        if (!type) return;
                        const ws = workbook.Sheets[name];
                        if (!ws) return;
                        const jsonData = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
                        if (Array.isArray(jsonData) && jsonData.length > 0) {
                            out[type] = jsonData;
                        }
                    });
                    resolve(out);
                } catch (err) {
                    reject(err);
                }
            };
            reader.onerror = () => reject(new Error('Erreur de lecture du fichier'));
            reader.readAsArrayBuffer(file);
        });
    }

    /**
     * Mapper les données Excel vers un objet selon le type
     * ✅ ACCEPTE AUTOMATIQUEMENT TOUS LES CHAMPS (y compris les nouveaux)
     */
    mapExcelRowToObject(row, headers, type) {
        const fieldsData = this.getFieldsForType(type);
        if (!fieldsData) {
            return null;
        }

        const object = {};
        const fieldLabels = this.getFieldLabelsForType(type);
        
        // Créer un mapping inverse : label -> field name (exact + insensible à la casse)
        const labelToFieldMap = {};
        const labelToFieldMapLower = {};
        Object.keys(fieldLabels).forEach(field => {
            const label = fieldLabels[field];
            labelToFieldMap[label] = field;
            labelToFieldMapLower[label.toLowerCase().trim().replace(/\s+/g, ' ')] = field;
        });

        // Alias connus pour les variantes courantes (fallback génère parfois "codepostal" au lieu de "codePostal")
        const fieldAliases = { 'codepostal': 'codePostal', 'societecodepostal': 'societeCodePostal' };

        // Mapper TOUS les en-têtes Excel vers les champs (y compris les nouveaux)
        headers.forEach((header, index) => {
            if (!header || header.trim() === '') return;
            
            const headerNorm = String(header).trim().replace(/\s+/g, ' ');
            
            // 1. Chercher dans le mapping connu (exact puis insensible à la casse)
            let fieldName = labelToFieldMap[headerNorm] || labelToFieldMapLower[headerNorm.toLowerCase()];
            
            // 2. Si pas trouvé, générer un nom de champ depuis le label (pour les nouveaux champs)
            if (!fieldName) {
                // Convertir le label en nom de champ (ex: "Numéro SIRET" -> "numeroSIRET")
                fieldName = headerNorm
                    .toLowerCase()
                    .replace(/[^a-z0-9]+/g, ' ')
                    .trim()
                    .replace(/\s+/g, '')
                    .replace(/^[a-z]/, match => match.toUpperCase())
                    .replace(/\s([a-z])/g, (match, letter) => letter.toUpperCase());
                
                // Normaliser le nom (camelCase)
                fieldName = fieldName.charAt(0).toLowerCase() + fieldName.slice(1);
                
                // Corriger les alias connus (ex: "codepostal" -> "codePostal")
                fieldName = fieldAliases[fieldName] || fieldName;
            }
            
            // 3. Mapper la valeur
            if (row[index] !== undefined && row[index] !== null && row[index] !== '') {
                let value = row[index];

                // Champs date : normaliser en "YYYY-MM-DD" (format interne)
                if (this.isDateFieldName(fieldName)) {
                    const parsed = this.parseExcelDateToYYYYMMDD(value);
                    object[fieldName] = parsed;
                    return;
                }

                // Convertir les types appropriés
                if (fieldName.includes('Pourcent') || fieldName.includes('pourcentage') || fieldName.includes('taux') || fieldName === 'remise' || fieldName === 'usageProPourcent') {
                    value = parseFloat(value) || 0;
                } else if (fieldName.includes('Parts') || fieldName.includes('Salaries') || fieldName.includes('kilometrage') || fieldName.includes('puissance') || fieldName.includes('CV') || fieldName.includes('nombre') || fieldName.includes('effectif')) {
                    value = parseInt(value) || 0;
                } else if (typeof value === 'string') {
                    value = value.trim();
                }
                
                object[fieldName] = value;
            }
        });

        return object;
    }

    /**
     * Obtenir les labels de champs pour un type
     * ✅ Utilise le même schéma que getFieldsForType — source unique, toujours synchronisé
     */
    getFieldLabelsForType(type) {
        const schema = this.getImportSchema(type);
        if (!schema) return {};
        const merged = this.mergeSchemaWithExistingData(schema, type);
        return this.generateFieldLabels(merged.exampleObject || {}, merged.defaultLabels || {});
    }

    /**
     * Importer une liste de sociétés dans `currentAdmin.societesEnAttente` (comme associés en attente).
     * L'utilisateur confirme ensuite dans « Imports en attente » pour créer ou mettre à jour les sociétés.
     *
     * Modèle requis (template `societes`) :
     * - raisonSociale
     * - siret (14 chiffres, tolère les chiffres seuls)
     * - dateDebut (exercice)
     * - dateFin (exercice)
     */
    async importSocietes(data) {
        const currentAdmin = (typeof dataManager !== 'undefined' ? dataManager.getCurrentAdministrateur() : null) ||
            (typeof window !== 'undefined' ? window.currentAdmin : null);

        if (!currentAdmin || typeof currentAdmin !== 'object') {
            throw new Error('Aucun administrateur trouvé pour l’import');
        }
        if (currentAdmin.createdBy) {
            throw new Error('Impossible d’importer des sociétés depuis ce type de compte');
        }

        function normDigits14(v) {
            let d = String(v || '').replace(/\D/g, '');
            if (!d) return '';
            if (d.length < 14) d = d.padStart(14, '0');
            if (d.length > 14) d = d.slice(-14);
            return d;
        }

        const EXAMPLE_SOCIETE_NAME_NORM = 'societe exemple';
        const EXAMPLE_SOCIETE_SIRET_14 = '12345678901234';

        function normalizeForCompare(str) {
            try {
                return String(str || '')
                    .normalize('NFD')
                    .replace(/[\u0300-\u036f]/g, '')
                    .trim()
                    .toLowerCase();
            } catch (e) {
                return String(str || '')
                    .replace(/[éèêë]/g, 'e')
                    .replace(/[àâä]/g, 'a')
                    .replace(/[îï]/g, 'i')
                    .replace(/[ôö]/g, 'o')
                    .replace(/[ùûü]/g, 'u')
                    .trim()
                    .toLowerCase();
            }
        }

        const headers = data[0] || [];
        const rows = data.slice(1).filter(row => row && row.length > 0 && row.some(cell => cell !== undefined && cell !== null && String(cell).trim() !== ''));

        const existingList = (typeof currentAdmin.getSocietes === 'function')
            ? currentAdmin.getSocietes()
            : (Array.isArray(currentAdmin.societes) ? currentAdmin.societes : []);

        // Ne pas garder la "Société Exemple" (template) si elle existe déjà dans la liste.
        if (typeof currentAdmin.removeSocieteByCode === 'function' && Array.isArray(existingList)) {
            const codesToRemove = existingList
                .filter(s => {
                    if (!s) return false;
                    const nameNorm = normalizeForCompare(s.raisonSociale);
                    const siret14 = normDigits14(s.siret);
                    return nameNorm === EXAMPLE_SOCIETE_NAME_NORM || siret14 === EXAMPLE_SOCIETE_SIRET_14;
                })
                .map(s => s.codeInterne)
                .filter(Boolean);

            codesToRemove.forEach(code => currentAdmin.removeSocieteByCode(code));
        }

        // Sociétés déjà confirmées (même SIRET) : ne pas recopier en « imports en attente »
        const confirmedList = (typeof currentAdmin.getSocietes === 'function')
            ? currentAdmin.getSocietes()
            : (Array.isArray(currentAdmin.societes) ? currentAdmin.societes : []);
        const existingBySiret = new Map();
        (confirmedList || []).forEach(function (s) {
            if (!s) return;
            const k = normDigits14(s.siret);
            if (k) existingBySiret.set(k, true);
        });

        // File d'attente : fusionner l'existant avec les lignes du fichier (clé SIRET 14).
        currentAdmin.societesEnAttente = Array.isArray(currentAdmin.societesEnAttente) ? currentAdmin.societesEnAttente : [];
        const pendingBySiret = new Map();
        function societeTodayYMD() {
            const d = new Date();
            return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
        }
        currentAdmin.societesEnAttente.forEach(function (p) {
            if (!p) return;
            const k = normDigits14(p.siret);
            if (k) {
                pendingBySiret.set(k, {
                    raisonSociale: p.raisonSociale || '',
                    siret: k,
                    dateDebut: p.dateDebut || '',
                    dateFin: p.dateFin || '',
                    /** Date du 1er import Excel en file d’attente (YYYY-MM-DD) — conservée à la confirmation. */
                    dateImport: p.dateImport || ''
                });
            }
        });

        const fileSeen = new Set();
        let added = 0;
        let updated = 0;
        let duplicatesSkipped = 0;

        rows.forEach(row => {
            const socData = this.mapExcelRowToObject(row, headers, 'societes');
            if (!socData) return;

            const raisonSociale = (socData.raisonSociale || '').toString().trim().toUpperCase();
            const siret14 = normDigits14(socData.siret);
            if (!raisonSociale || !siret14) return;

            const raisonNorm = normalizeForCompare(raisonSociale);
            const isExampleRow = raisonNorm === EXAMPLE_SOCIETE_NAME_NORM || siret14 === EXAMPLE_SOCIETE_SIRET_14;
            if (isExampleRow) return;

            const dateDebut = this.parseExcelDateToYYYYMMDD(socData.dateDebut);
            const dateFin = this.parseExcelDateToYYYYMMDD(socData.dateFin);

            const pendingObj = {
                raisonSociale: raisonSociale,
                siret: siret14,
                dateDebut: dateDebut || '',
                dateFin: dateFin || '',
                dateImport: societeTodayYMD()
            };

            // Doublon : même SIRET déjà vu sur une autre ligne du fichier
            if (fileSeen.has(siret14)) {
                duplicatesSkipped++;
                return;
            }

            // Doublon : société déjà confirmée (même SIRET en base)
            if (existingBySiret.has(siret14)) {
                duplicatesSkipped++;
                return;
            }

            // Doublon : file d'attente identique (même SIRET + mêmes champs)
            if (pendingBySiret.has(siret14)) {
                const prev = pendingBySiret.get(siret14);
                if (this.societeEnAttenteEquals(prev, pendingObj)) {
                    duplicatesSkipped++;
                    return;
                }
                pendingBySiret.set(siret14, Object.assign({}, pendingObj, {
                    dateImport: prev.dateImport || pendingObj.dateImport
                }));
                updated++;
                fileSeen.add(siret14);
                return;
            }

            fileSeen.add(siret14);
            pendingBySiret.set(siret14, pendingObj);
            added++;
        });

        currentAdmin.societesEnAttente = Array.from(pendingBySiret.values());

        if (typeof dataManager !== 'undefined' && typeof dataManager.saveToLocalStorage === 'function') {
            dataManager.saveToLocalStorage();
        }
        if (typeof window !== 'undefined') {
            window.currentAdmin = currentAdmin;
        }

        const result = { added, updated, deleted: 0, duplicatesSkipped, identicalSkipped: 0 };
        try {
            if (typeof refreshGestionComptesSection === 'function') refreshGestionComptesSection();
        } catch (_) {}
        return result;
    }

    /**
     * Importer les établissements dans etablissementsEnAttente (comme associés en attente).
     * L'utilisateur peut ensuite confirmer les sélectionnés pour les ajouter aux établissements.
     */
    async importEtablissements(data) {
        const currentAdmin = (typeof dataManager !== 'undefined' ? dataManager.getCurrentAdministrateur() : null) ||
                            (typeof window !== 'undefined' ? window.currentAdmin : null);
        
        if (!currentAdmin || !currentAdmin.societe) {
            throw new Error('Aucune société trouvée');
        }

        const exercice = currentAdmin.societe.getExerciceActif();
        if (!exercice || !exercice.juridique) {
            throw new Error('Aucun exercice actif trouvé');
        }

        const headers = data[0] || [];
        const rows = data.slice(1).filter(row => row && row.length > 0 && row.some(cell => cell !== undefined && cell !== null && String(cell).trim() !== ''));

        const existing = exercice.juridique.etablissementsSecondaires || [];
        const existingMap = new Map();
        existing.forEach(e => {
            const key = this.buildEtablissementDuplicateKey(e);
            if (key) existingMap.set(key, e);
        });

        const existingEnAttente = exercice.juridique.etablissementsEnAttente || [];
        const enAttenteMap = new Map();
        existingEnAttente.forEach(e => {
            const key = this.buildEtablissementDuplicateKey(e);
            if (key) enAttenteMap.set(key, e);
        });

        let added = 0;
        let updated = 0;
        let duplicatesSkipped = 0;

        rows.forEach((row, index) => {
            const etablissementData = this.mapExcelRowToObject(row, headers, 'etablissements');
            if (!etablissementData || Object.keys(etablissementData).length === 0) return;

            if (this.isEtablissementTemplateExampleRow(etablissementData)) return;

            let denomination = (etablissementData.denomination || '').trim();
            const siretStr = etablissementData.siret != null ? String(etablissementData.siret).trim() : '';
            if (!denomination && !siretStr) return;
            if (!denomination) denomination = siretStr || 'Établissement';

            const etablissement = {
                denomination: denomination,
                siret: etablissementData.siret || '',
                adresse: etablissementData.adresse || '',
                codePostal: etablissementData.codePostal || '',
                ville: etablissementData.ville || '',
                telephone: etablissementData.telephone || '',
                email: etablissementData.email || '',
                activite: etablissementData.activite || '',
                nombreSalaries: etablissementData.nombreSalaries || 0
            };
            Object.keys(etablissementData).forEach(key => {
                if (!etablissement.hasOwnProperty(key) && etablissementData[key] !== undefined && etablissementData[key] !== null && etablissementData[key] !== '') {
                    etablissement[key] = etablissementData[key];
                }
            });

            const duplicateKey = this.buildEtablissementDuplicateKey(etablissement);
            if (!duplicateKey) return;

            if (existingMap.has(duplicateKey)) {
                duplicatesSkipped++;
                return;
            }

            const existingEnAttenteItem = enAttenteMap.get(duplicateKey);
            if (existingEnAttenteItem) {
                if (this.etablissementDataEquals(existingEnAttenteItem, etablissement)) {
                    duplicatesSkipped++;
                    return;
                }
                Object.assign(existingEnAttenteItem, etablissement);
                updated++;
                return;
            }

            if (enAttenteMap.has(duplicateKey)) {
                duplicatesSkipped++;
                return;
            }

            added++;
            enAttenteMap.set(duplicateKey, etablissement);
        });

        exercice.juridique.etablissementsEnAttente = Array.from(enAttenteMap.values());
        exercice.juridique.nombreEtablissementsEnAttente = exercice.juridique.etablissementsEnAttente.length;

        const etablissementsExistants = exercice.juridique.etablissementsSecondaires || [];
        const enAttente = exercice.juridique.etablissementsEnAttente || [];
        const slotsMinimum = etablissementsExistants.length + enAttente.length;
        const prevNombre = exercice.juridique.nombreEtablissements || 0;
        exercice.juridique.nombreEtablissements = Math.max(prevNombre + added, slotsMinimum);

        if (typeof dataManager !== 'undefined' && dataManager.saveToLocalStorage) {
            dataManager.saveToLocalStorage();
        }

        return { added, updated, deleted: 0, duplicatesSkipped, identicalSkipped: 0 };
    }

    buildEtablissementDuplicateKey(e) {
        const n = (v) => String(v ?? '').toLowerCase().trim();
        const siret = n(e.siret);
        const denom = n(e.denomination);
        return siret || denom || '';
    }

    /**
     * Comparer deux établissements : true si données identiques (aucune modification)
     */
    etablissementDataEquals(a, b) {
        const keys = ['denomination', 'siret', 'adresse', 'codePostal', 'ville', 'telephone', 'email', 'activite', 'nombreSalaries'];
        for (const k of keys) {
            if (this._normVal(a[k]) !== this._normVal(b[k])) return false;
        }
        return true;
    }

    /**
     * Comparer deux fiches société en attente (même SIRET + mêmes champs) — sinon comptage « modifié » à tort.
     */
    societeEnAttenteEquals(a, b) {
        if (!a || !b) return false;
        const digits14 = (v) => {
            let d = String(v ?? '').replace(/\D/g, '');
            if (!d) return '';
            if (d.length < 14) d = d.padStart(14, '0');
            if (d.length > 14) d = d.slice(-14);
            return d;
        };
        return digits14(a.siret) === digits14(b.siret)
            && this._normVal(a.raisonSociale) === this._normVal(b.raisonSociale)
            && this._normVal(a.dateDebut) === this._normVal(b.dateDebut)
            && this._normVal(a.dateFin) === this._normVal(b.dateFin);
    }

    /**
     * Importer les filiales/participations dans participationsEnAttente (comme associés/établissements en attente).
     * L'utilisateur peut ensuite confirmer les sélectionnés pour les ajouter aux participations.
     */
    async importFiliales(data) {
        const currentAdmin = (typeof dataManager !== 'undefined' ? dataManager.getCurrentAdministrateur() : null) ||
                            (typeof window !== 'undefined' ? window.currentAdmin : null);
        if (!currentAdmin || !currentAdmin.societe) {
            throw new Error('Aucune société trouvée');
        }
        const exercice = currentAdmin.societe.getExerciceActif();
        if (!exercice || !exercice.juridique) {
            throw new Error('Aucun exercice actif trouvé');
        }
        const headers = data[0] || [];
        const rows = data.slice(1).filter(row => row && row.length > 0 && row[0]);

        const existing = exercice.juridique.participations || [];
        const existingMap = new Map();
        existing.forEach(p => {
            const key = this.buildParticipationDuplicateKey(p);
            if (key) existingMap.set(key, p);
        });

        const existingEnAttente = exercice.juridique.participationsEnAttente || [];
        const enAttenteMap = new Map();
        existingEnAttente.forEach(p => {
            const key = this.buildParticipationDuplicateKey(p);
            if (key) enAttenteMap.set(key, p);
        });

        let added = 0;
        let updated = 0;
        let duplicatesSkipped = 0;

        rows.forEach((row, index) => {
            const partData = this.mapExcelRowToObject(row, headers, 'filiales');
            if (!partData) return;

            const societe = partData.societe || partData.denomination || '';
            if (!societe) return;

            const participation = {
                societe: societe,
                forme: partData.forme || '',
                siren: partData.siren || '',
                siret: partData.siret || '',
                pourcentageCapital: partData.pourcentageCapital || 0,
                pourcentageVote: partData.pourcentageVote || 0,
                role: partData.role || ''
            };
            Object.keys(partData).forEach(key => {
                if (!participation.hasOwnProperty(key) && partData[key] !== undefined && partData[key] !== null && partData[key] !== '') {
                    participation[key] = partData[key];
                }
            });

            const duplicateKey = this.buildParticipationDuplicateKey(participation);
            if (!duplicateKey) return;

            if (existingMap.has(duplicateKey)) {
                duplicatesSkipped++;
                return;
            }

            const existingEnAttenteItem = enAttenteMap.get(duplicateKey);
            if (existingEnAttenteItem) {
                if (this.participationDataEquals(existingEnAttenteItem, participation)) {
                    duplicatesSkipped++;
                    return;
                }
                Object.assign(existingEnAttenteItem, participation);
                updated++;
                return;
            }

            if (enAttenteMap.has(duplicateKey)) {
                duplicatesSkipped++;
                return;
            }

            added++;
            enAttenteMap.set(duplicateKey, participation);
        });

        exercice.juridique.participationsEnAttente = Array.from(enAttenteMap.values());
        exercice.juridique.nombreParticipationsEnAttente = exercice.juridique.participationsEnAttente.length;

        if (typeof dataManager !== 'undefined' && dataManager.saveToLocalStorage) {
            dataManager.saveToLocalStorage();
        }

        return { added, updated, deleted: 0, duplicatesSkipped, identicalSkipped: 0 };
    }

    buildParticipationDuplicateKey(p) {
        const n = (v) => String(v ?? '').toLowerCase().trim();
        const siret = n(p.siret);
        const societe = n(p.societe || p.denomination);
        return siret || societe || '';
    }

    /**
     * Comparer deux participations : true si données identiques (aucune modification)
     */
    participationDataEquals(a, b) {
        const keys = ['societe', 'forme', 'siren', 'siret', 'pourcentageCapital', 'pourcentageVote', 'role'];
        for (const k of keys) {
            if (this._normVal(a[k]) !== this._normVal(b[k])) return false;
        }
        return true;
    }

    /**
     * Importer les utilisateurs dans utilisateursEnAttente uniquement (même logique que les autres imports en attente).
     * Aucune écriture directe dans la liste « définitive » : confirmation via la vue Imports en attente / Utilisateurs Ma Société.
     */
    async importUtilisateurs(data) {
        const currentAdmin = (typeof dataManager !== 'undefined' ? dataManager.getCurrentAdministrateur() : null) ||
                            (typeof window !== 'undefined' ? window.currentAdmin : null);
        if (!currentAdmin || !currentAdmin.societe) {
            throw new Error('Aucune société trouvée');
        }
        const exercice = currentAdmin.societe.getExerciceActif();
        if (!exercice || !exercice.juridique) {
            throw new Error('Aucun exercice actif trouvé');
        }

        const headers = data[0] || [];
        const rows = data.slice(1).filter(row => row && row.length > 0 && row[0]);

        let emailsAdmins = new Set();
        try {
            if (typeof getUtilisateursMaSociete === 'function') {
                (getUtilisateursMaSociete() || []).forEach(function (a) {
                    const em = (a.dirigeant && a.dirigeant.email ? String(a.dirigeant.email) : '').trim().toLowerCase();
                    if (em) emailsAdmins.add(em);
                });
            }
        } catch (e) { /* ignore */ }

        const j = exercice.juridique;
        const existingEnAttente = j.utilisateursEnAttente || [];
        const enAttenteMap = new Map();
        existingEnAttente.forEach(function (u) {
            const key = (u.email || u.nom || '').toLowerCase().trim();
            if (key) enAttenteMap.set(key, u);
        });

        let added = 0;
        let updated = 0;
        let duplicatesSkipped = 0;

        rows.forEach((row, index) => {
            const utilisateurData = this.mapExcelRowToObject(row, headers, 'utilisateurs');
            if (!utilisateurData) return;

            const emailRaw = utilisateurData.email || '';
            const nom = utilisateurData.nom || '';
            if (!emailRaw && !nom) return;

            const utilisateur = {
                nom: utilisateurData.nom || '',
                prenom: utilisateurData.prenom || '',
                email: utilisateurData.email || '',
                telephone: utilisateurData.telephone || '',
                role: utilisateurData.role || '',
                actif: utilisateurData.actif !== undefined ? utilisateurData.actif : true
            };
            Object.keys(utilisateurData).forEach(key => {
                if (!utilisateur.hasOwnProperty(key) && utilisateurData[key] !== undefined && utilisateurData[key] !== null && utilisateurData[key] !== '') {
                    utilisateur[key] = utilisateurData[key];
                }
            });

            const emailNorm = (utilisateur.email || '').trim().toLowerCase();
            if (emailNorm && emailsAdmins.has(emailNorm)) {
                duplicatesSkipped++;
                return;
            }

            const key = (utilisateur.email || utilisateur.nom).toLowerCase().trim();
            if (!key) return;

            const existingEnAttenteItem = enAttenteMap.get(key);
            if (existingEnAttenteItem) {
                if (this.utilisateurDataEquals(existingEnAttenteItem, utilisateur)) {
                    duplicatesSkipped++;
                    return;
                }
                Object.assign(existingEnAttenteItem, utilisateur);
                updated++;
                return;
            }

            added++;
            enAttenteMap.set(key, utilisateur);
        });

        j.utilisateursEnAttente = Array.from(enAttenteMap.values());
        j.nombreUtilisateursEnAttente = j.utilisateursEnAttente.length;
        j.nombreUtilisateurs = j.nombreUtilisateursEnAttente;

        if (typeof dataManager !== 'undefined' && dataManager.saveToLocalStorage) {
            dataManager.saveToLocalStorage();
        }

        return { added, updated, deleted: 0, duplicatesSkipped, identicalSkipped: 0 };
    }

    /**
     * Comparer deux utilisateurs : true si données identiques (aucune modification)
     */
    utilisateurDataEquals(a, b) {
        const keys = ['nom', 'prenom', 'email', 'telephone', 'role'];
        for (const k of keys) {
            if (this._normVal(a[k]) !== this._normVal(b[k])) return false;
        }
        const actifA = a.actif !== undefined ? Boolean(a.actif) : true;
        const actifB = b.actif !== undefined ? Boolean(b.actif) : true;
        if (actifA !== actifB) return false;
        return true;
    }

    /**
     * Normaliser une valeur pour comparaison (chaîne trim/lower, nombre, date en yyyy-MM-dd)
     */
    _normVal(v) {
        if (v === null || v === undefined) return '';
        if (typeof v === 'number') return String(v);
        const s = String(v).trim();
        const n = Number(s);
        if (!isNaN(n) && n >= 1 && n < 1000000) {
            const d = new Date((n - 25569) * 86400 * 1000);
            if (!isNaN(d.getTime())) return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
        }
        const d = new Date(v);
        if (!isNaN(d.getTime())) return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
        return s.toLowerCase().replace(/\s+/g, ' ');
    }

    /**
     * Comparer deux associés : true si les données sont identiques (même éléments → ne rien faire)
     */
    associeDataEquals(a, b) {
        const rawA = typeof a?.toJSON === 'function' ? a.toJSON() : (a || {});
        const rawB = typeof b?.toJSON === 'function' ? b.toJSON() : (b || {});
        const keys = ['nom', 'prenom', 'titre', 'email', 'telephone', 'nombreParts', 'montantParts', 'adresse', 'codePostal', 'ville',
            'dateEntree', 'dateSortie', 'dateNaissance', 'lieuNaissance', 'nationalite', 'typePieceIdentite', 'numeroPieceIdentite', 'expirationPieceIdentite',
            'regimeMatrimonial', 'conjointNom', 'conjointPrenom', 'pourcentageCapital', 'pourcentageDroitsVote', 'valeurTotaleParts',
            'typeAssocie', 'societeDenomination', 'societeForme', 'societeAdresse', 'societeCodePostal', 'societeVille', 'representantNom', 'representantPrenom', 'representantFonction',
            'utiliseVehicule', 'typeVehicule', 'marqueVehicule', 'modeleVehicule', 'immatriculationVehicule', 'energieVehicule', 'dateAchatVehicule', 'kilometrageVehicule', 'proprietaireVehicule', 'usageProPourcent', 'puissanceFiscaleCV'];
        for (const k of keys) {
            if (this._normVal(rawA[k]) !== this._normVal(rawB[k])) return false;
        }
        return true;
    }

    /**
     * Construire une clé de doublon pour un associé : nom + prénom + date de naissance + lieu de naissance + adresse complète
     */
    buildAssocieDuplicateKey(a) {
        const norm = (v) => String(v ?? '').toLowerCase().trim().replace(/\s+/g, ' ');
        const dateNorm = (v) => {
            if (v == null || v === '') return '';
            const s = String(v).trim();
            const n = Number(s);
            if (!isNaN(n) && n > 0 && n < 1000000) {
                const d = new Date((n - 25569) * 86400 * 1000);
                if (!isNaN(d.getTime())) return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
            }
            const d = new Date(v);
            if (!isNaN(d.getTime())) return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
            return norm(s);
        };
        const nom = norm(a.nom);
        const prenom = norm(a.prenom);
        const dateNaissance = dateNorm(a.dateNaissance);
        const lieuNaissance = norm(a.lieuNaissance);
        const adresse = norm(a.adresse);
        const codePostal = norm(a.codePostal);
        const ville = norm(a.ville);
        const adresseComplete = [adresse, codePostal, ville].filter(Boolean).join(' ');
        return [nom, prenom, dateNaissance, lieuNaissance, adresseComplete].join('|');
    }

    /**
     * Importer les associés dans associesEnAttente (comme utilisateurs en attente).
     * L'utilisateur peut ensuite confirmer les sélectionnés pour les ajouter aux associés.
     */
    async importAssocies(data) {
        const currentAdmin = (typeof dataManager !== 'undefined' ? dataManager.getCurrentAdministrateur() : null) ||
                            (typeof window !== 'undefined' ? window.currentAdmin : null);
        
        if (!currentAdmin || !currentAdmin.societe) {
            throw new Error('Aucune société trouvée');
        }

        const exercice = currentAdmin.societe.getExerciceActif();
        if (!exercice || !exercice.juridique) {
            throw new Error('Aucun exercice actif trouvé');
        }

        const headers = data[0] || [];
        const rows = data.slice(1).filter(row => row && row.length > 0 && (row[0] || row[1] || row[2]));

        const existingAssocies = exercice.juridique.associes || [];
        const existingAssociesMap = new Map();
        existingAssocies.forEach(a => {
            const raw = typeof a.toJSON === 'function' ? a.toJSON() : a;
            const key = this.buildAssocieDuplicateKey(raw);
            if (key !== '||||') existingAssociesMap.set(key, a);
        });

        const existingEnAttente = exercice.juridique.associesEnAttente || [];
        const enAttenteMap = new Map();
        existingEnAttente.forEach(a => {
            const raw = typeof a === 'object' ? a : {};
            const key = this.buildAssocieDuplicateKey(raw);
            if (key !== '||||') enAttenteMap.set(key, a);
        });

        let added = 0;
        let updated = 0;
        let duplicatesSkipped = 0;

        rows.forEach((row, index) => {
            const associeData = this.mapExcelRowToObject(row, headers, 'associes');
            if (!associeData) return;

            const nom = associeData.nom || '';
            const prenom = associeData.prenom || '';
            if (!nom && !prenom) return;

            const duplicateKey = this.buildAssocieDuplicateKey(associeData);
            if (duplicateKey === '||||') return;

            if (existingAssociesMap.has(duplicateKey)) {
                duplicatesSkipped++;
                return;
            }

            const associePlain = {
                titre: associeData.titre || '',
                nom,
                prenom,
                email: associeData.email || '',
                telephone: associeData.telephone || '',
                nombreParts: associeData.nombreParts || 0,
                montantParts: associeData.montantParts || 0,
                adresse: associeData.adresse || '',
                codePostal: associeData.codePostal || '',
                ville: associeData.ville || '',
                dateEntree: associeData.dateEntree || '',
                dateSortie: associeData.dateSortie || '',
                etatCivil: associeData.etatCivil || '',
                utiliseVehicule: associeData.utiliseVehicule || '',
                typeVehicule: associeData.typeVehicule || '',
                marqueVehicule: associeData.marqueVehicule || '',
                modeleVehicule: associeData.modeleVehicule || '',
                immatriculationVehicule: associeData.immatriculationVehicule || '',
                energieVehicule: associeData.energieVehicule || '',
                dateAchatVehicule: associeData.dateAchatVehicule || '',
                kilometrageVehicule: associeData.kilometrageVehicule || 0,
                proprietaireVehicule: associeData.proprietaireVehicule || '',
                usageProPourcent: associeData.usageProPourcent || 0,
                puissanceFiscaleCV: associeData.puissanceFiscaleCV || 0,
                dateNaissance: associeData.dateNaissance || '',
                lieuNaissance: associeData.lieuNaissance || '',
                nationalite: associeData.nationalite || '',
                typePieceIdentite: associeData.typePieceIdentite || '',
                numeroPieceIdentite: associeData.numeroPieceIdentite || '',
                expirationPieceIdentite: associeData.expirationPieceIdentite || '',
                regimeMatrimonial: associeData.regimeMatrimonial || '',
                conjointNom: associeData.conjointNom || '',
                conjointPrenom: associeData.conjointPrenom || '',
                pourcentageCapital: associeData.pourcentageCapital || 0,
                pourcentageDroitsVote: associeData.pourcentageDroitsVote || 0,
                valeurTotaleParts: associeData.valeurTotaleParts || 0
            };
            associePlain.id = associePlain.id || 'associe_enattente_' + Date.now() + '_' + index;

            const existingEnAttenteItem = enAttenteMap.get(duplicateKey);
            if (existingEnAttenteItem) {
                if (this.associeDataEquals(existingEnAttenteItem, associePlain)) {
                    duplicatesSkipped++;
                    return;
                }
                Object.assign(existingEnAttenteItem, associePlain);
                updated++;
                return;
            }

            if (enAttenteMap.has(duplicateKey)) {
                duplicatesSkipped++;
                return;
            }

            added++;
            enAttenteMap.set(duplicateKey, associePlain);
        });

        exercice.juridique.associesEnAttente = Array.from(enAttenteMap.values());
        exercice.juridique.nombreAssociesEnAttente = exercice.juridique.associesEnAttente.length;

        // Mettre à jour le nombre de fiches dans Paramètres : récupérer la valeur actuelle + nombre d'associés importés
        if (added > 0) {
            const nombreFichesActuel = parseInt(exercice.juridique.nombreAssocies, 10) || 0;
            exercice.juridique.nombreAssocies = nombreFichesActuel + added;
        }

        return { added, updated, deleted: 0, duplicatesSkipped, identicalSkipped: 0 };
    }

    /**
     * Afficher la fenêtre de succès d'import (modale améliorée avec contrôle doublons pour associés)
     */
    showImportSuccessModal(result, importType) {
        const added = result.added || 0;
        const updated = result.updated || 0;
        const deleted = result.deleted || 0;
        const duplicatesSkipped = result.duplicatesSkipped || 0;
        const identicalSkipped = result.identicalSkipped || 0;
        const isComplet = importType === 'complet';
        const isAssocies = importType === 'associes';
        const isUtilisateurs = importType === 'utilisateurs';
        const isEtablissements = importType === 'etablissements';
        const isFiliales = importType === 'filiales' || importType === 'participations';
        const isSocietes = importType === 'societes';
        const hasDoublons = duplicatesSkipped > 0;

        const modalId = 'importSuccessModal_' + Date.now();

        const byTypeSection = isComplet && result.byType ? `
            <div style="margin-top: 16px; padding: 16px; background: #f8fafc; border-radius: 12px; border: 1px solid #e2e8f0;">
                <div style="font-weight: 700; color: var(--text-primary); margin-bottom: 12px; font-size: 14px;">Détail par type</div>
                <div style="display: grid; gap: 8px; font-size: 13px;">
                    <div style="display: flex; justify-content: space-between;"><span>👤 Associés</span><span>+${result.byType.associes?.added || 0} / mod. ${result.byType.associes?.updated || 0}${(result.byType.associes?.duplicatesSkipped || 0) > 0 ? ` / ⚠️ ${result.byType.associes.duplicatesSkipped} doubl.` : ''}</span></div>
                    <div style="display: flex; justify-content: space-between;"><span>🏢 Établissements</span><span>+${result.byType.etablissements?.added || 0} / mod. ${result.byType.etablissements?.updated || 0}${(result.byType.etablissements?.duplicatesSkipped || 0) > 0 ? ` / ⚠️ ${result.byType.etablissements.duplicatesSkipped} doubl.` : ''}</span></div>
                    <div style="display: flex; justify-content: space-between;"><span>🏛️ Filiales & Participations</span><span>+${result.byType.filiales?.added || 0} / mod. ${result.byType.filiales?.updated || 0}${(result.byType.filiales?.duplicatesSkipped || 0) > 0 ? ` / ⚠️ ${result.byType.filiales.duplicatesSkipped} doubl.` : ''}</span></div>
                    <div style="display: flex; justify-content: space-between;"><span>👥 Utilisateurs</span><span>+${result.byType.utilisateurs?.added || 0} / mod. ${result.byType.utilisateurs?.updated || 0}${(result.byType.utilisateurs?.duplicatesSkipped || 0) > 0 ? ` / ⚠️ ${result.byType.utilisateurs.duplicatesSkipped} doubl.` : ''}</span></div>
                </div>
            </div>
        ` : '';

        const doublonsLabel = isAssocies ? 'Contrôle des doublons (associés)' : (isUtilisateurs ? 'Contrôle des doublons (utilisateurs)' : (isEtablissements ? 'Contrôle des doublons (établissements)' : (isFiliales ? 'Contrôle des doublons (filiales/participations)' : (isSocietes ? 'Contrôle des doublons (sociétés)' : (isComplet ? 'Doublons ignorés (tous types)' : 'Doublons ignorés')))));
        const doublonsDetail = isAssocies
            ? 'Lignes déjà en base ou en attente (même clé), ou strictement identiques à une fiche déjà en attente : comptées comme doublons (pas comme « modifiés »). Critères de clé : Nom + Prénom + Date de naissance + Lieu de naissance + Adresse.'
            : (isUtilisateurs ? 'Lignes en conflit avec la base ou une fiche déjà en attente ; ou strictement identiques à une fiche en attente : comptées comme doublons (pas comme « modifiés »).' : (isEtablissements ? 'Lignes déjà présentes dans les établissements ou en attente (même SIRET ou dénomination), ou strictement identiques à une fiche déjà en attente : comptées comme doublons (pas comme « modifiés »).' : (isFiliales ? 'Lignes déjà présentes dans les participations ou en attente (même SIRET ou société), ou strictement identiques à une fiche déjà en attente : comptées comme doublons (pas comme « modifiés »).' : (isSocietes ? 'Doublons dans le fichier (même SIRET), société déjà confirmée, ou fiche en attente strictement identique : comptés comme doublons (pas comme « modifiés »).' : 'Doublons détectés et ignorés.'))));
        const doublonsSection = hasDoublons ? `
            <div style="margin-top: 0; padding: 16px; background: linear-gradient(135deg, #fef3c7 0%, #fde68a 100%); border-radius: 12px; border-left: 4px solid #f59e0b;">
                <div style="display: flex; align-items: flex-start; gap: 12px;">
                    <span style="font-size: 24px;">⚠️</span>
                    <div style="flex: 1;">
                        <div style="font-weight: 700; color: #92400e; margin-bottom: 6px; font-size: 15px;">${doublonsLabel}</div>
                        <div style="font-size: 13px; color: #78350f; line-height: 1.5;">
                            <strong>${duplicatesSkipped} doublon(s) ignoré(s)</strong> — ${doublonsDetail}
                        </div>
                    </div>
                </div>
            </div>
        ` : '';

        const identicalSection = identicalSkipped > 0 ? `
            <div style="margin-top: 16px; padding: 16px; background: linear-gradient(135deg, #eff6ff 0%, #dbeafe 100%); border-radius: 12px; border-left: 4px solid #3b82f6;">
                <div style="display: flex; align-items: flex-start; gap: 12px;">
                    <span style="font-size: 24px;">ℹ️</span>
                    <div style="flex: 1;">
                        <div style="font-weight: 700; color: #1e40af; margin-bottom: 6px; font-size: 15px;">Éléments déjà identiques</div>
                        <div style="font-size: 13px; color: #1e3a8a; line-height: 1.5;">
                            <strong>${identicalSkipped} élément(s)</strong> identique(s) aux données existantes — aucune modification effectuée.
                        </div>
                    </div>
                </div>
            </div>
        ` : '';

        const modalHtml = `
            <div class="modal-overlay" id="${modalId}" onclick="if(event.target===this){ var _m=document.getElementById('${modalId}'); if(_m) _m.remove(); location.reload(); }" style="position: fixed; top: 0; left: 0; right: 0; bottom: 0; background: rgba(0, 0, 0, 0.55); backdrop-filter: blur(6px); display: flex; align-items: center; justify-content: center; padding: 24px; z-index: 10001;">
                <div class="import-success-modal-box" onclick="event.stopPropagation()" style="max-width: 520px; width: 100%; max-height: 90vh; border-radius: 20px; overflow: hidden; box-shadow: 0 24px 48px rgba(0,0,0,0.2); animation: scaleIn 0.3s ease-out; background: #fff; display: flex; flex-direction: column;">
                    <div style="flex-shrink: 0; background: linear-gradient(135deg, #10b981 0%, #059669 100%); padding: 28px 24px; color: white; position: relative; overflow: hidden;">
                        <div style="position: absolute; top: -40px; right: -40px; width: 160px; height: 160px; background: rgba(255,255,255,0.12); border-radius: 50%;"></div>
                        <div style="position: absolute; bottom: -30px; left: -30px; width: 120px; height: 120px; background: rgba(255,255,255,0.08); border-radius: 50%;"></div>
                        <div style="display: flex; align-items: center; gap: 16px; position: relative; z-index: 1;">
                            <div style="font-size: 48px; filter: drop-shadow(0 4px 8px rgba(0,0,0,0.2));">✅</div>
                            <div>
                                <h3 style="margin: 0 0 4px 0; font-size: 22px; font-weight: 700; text-shadow: 0 2px 4px rgba(0,0,0,0.15);">Import réussi</h3>
                                <p style="margin: 0; font-size: 14px; opacity: 0.95;">Résumé de l'import</p>
                            </div>
                        </div>
                    </div>
                    <div style="flex: 1; min-height: 0; overflow-y: auto; padding: 28px 24px; background: linear-gradient(180deg, #f8fafc 0%, #fff 100%);">
                        <div style="display: grid; gap: 12px;">
                            <div style="display: flex; align-items: center; justify-content: space-between; padding: 14px 16px; background: #f0fdf4; border-radius: 12px; border: 1px solid #bbf7d0;">
                                <span style="font-size: 15px; color: #166534;">✅ Élément(s) ajouté(s)</span>
                                <strong style="font-size: 18px; color: #15803d;">${added}</strong>
                            </div>
                            <div style="display: flex; align-items: center; justify-content: space-between; padding: 14px 16px; background: #eff6ff; border-radius: 12px; border: 1px solid #bfdbfe;">
                                <span style="font-size: 15px; color: #1e40af;">🔄 Élément(s) modifié(s)</span>
                                <strong style="font-size: 18px; color: #1d4ed8;">${updated}</strong>
                            </div>
                            <div style="display: flex; align-items: center; justify-content: space-between; padding: 14px 16px; background: #f1f5f9; border-radius: 12px; border: 1px solid #e2e8f0;">
                                <span style="font-size: 15px; color: #475569;">🗑️ Élément(s) supprimé(s)</span>
                                <strong style="font-size: 18px; color: #64748b;">${deleted}</strong>
                            </div>
                            ${byTypeSection}
                            ${doublonsSection}
                            ${identicalSection}
                            ${(isAssocies || isEtablissements || isFiliales || isUtilisateurs || isComplet || isSocietes) && (added > 0 || updated > 0) ? `
                            <div style="margin-top: 16px; padding: 16px; background: linear-gradient(135deg, #fef3c7 0%, #fde68a 100%); border-radius: 12px; border-left: 4px solid #f59e0b;">
                                <div style="font-weight: 600; color: #92400e; margin-bottom: 6px; font-size: 14px;">⏳ Confirmation requise</div>
                                <div style="font-size: 13px; color: #78350f; line-height: 1.5;">
                                    ${isComplet ? 'Les associés, établissements, filiales et utilisateurs ont été ajoutés en attente. Confirmez-les dans la vue Imports en attente pour les intégrer définitivement.' : (isSocietes ? 'Les sociétés ont été ajoutées en attente. Confirmez-les dans la vue Imports en attente pour les créer ou les mettre à jour dans votre liste.' : `Les ${isAssocies ? 'associés' : (isEtablissements ? 'établissements' : (isFiliales ? 'filiales/participations' : 'utilisateurs'))} ont été ajoutés en attente. Confirmez-les dans la vue pour les intégrer définitivement.`)}
                                </div>
                            </div>
                            ` : ''}
                        </div>
                    </div>
                    <div style="flex-shrink: 0; padding: 20px 24px; background: #f8fafc; border-top: 1px solid #e2e8f0; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px;">
                        ${(isAssocies || isEtablissements || isFiliales || isUtilisateurs || isComplet || isSocietes) && (added > 0 || updated > 0) ? `
                        <button type="button" onclick="(function(){ var m=document.getElementById('${modalId}'); if(m) m.remove(); setTimeout(function(){ if(typeof window.openImportsEnAttenteTab === 'function') window.openImportsEnAttenteTab(); else if(typeof showView === 'function') showView('importsEnAttente'); }, 50); var sid='${isSocietes ? 'societesListEnAttente' : (isComplet ? 'associesListEnAttente' : (isAssocies ? 'associesListEnAttente' : (isEtablissements ? 'etablissementsListEnAttente' : (isFiliales ? 'participationsListEnAttente' : 'umsListEnAttenteVue'))))}'; setTimeout(function(){ var el=document.getElementById(sid); if(el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 500); })();" style="
                            background: linear-gradient(135deg, #f59e0b 0%, #d97706 100%);
                            color: white;
                            border: none;
                            padding: 12px 24px;
                            border-radius: 12px;
                            font-size: 14px;
                            font-weight: 600;
                            cursor: pointer;
                            box-shadow: 0 4px 12px rgba(245, 158, 11, 0.35);
                            transition: transform 0.2s, box-shadow 0.2s;
                        " onmouseover="this.style.transform='translateY(-2px)'; this.style.boxShadow='0 6px 16px rgba(245, 158, 11, 0.4)';" onmouseout="this.style.transform='translateY(0)'; this.style.boxShadow='0 4px 12px rgba(245, 158, 11, 0.35)';">
                            ${isSocietes ? '🏢' : (isComplet ? '📦' : (isAssocies ? '👥' : (isEtablissements ? '🏢' : (isFiliales ? '🏛️' : '👤'))))} Voir les imports en attente
                        </button>
                        ` : ''}
                        <button type="button" onclick="document.getElementById('${modalId}')?.remove(); location.reload();" style="
                            background: linear-gradient(135deg, #10b981 0%, #059669 100%);
                            color: white;
                            border: none;
                            padding: 12px 28px;
                            border-radius: 12px;
                            font-size: 15px;
                            font-weight: 600;
                            cursor: pointer;
                            box-shadow: 0 4px 12px rgba(16, 185, 129, 0.35);
                            transition: transform 0.2s, box-shadow 0.2s;
                            margin-left: auto;
                        " onmouseover="this.style.transform='translateY(-2px)'; this.style.boxShadow='0 6px 16px rgba(16, 185, 129, 0.4)';" onmouseout="this.style.transform='translateY(0)'; this.style.boxShadow='0 4px 12px rgba(16, 185, 129, 0.35)';">
                            Fermer
                        </button>
                    </div>
                </div>
            </div>
        `;

        document.body.insertAdjacentHTML('beforeend', modalHtml);
    }

    /**
     * Obtenir l'historique des imports
     */
    getImportHistory() {
        try {
            const stored = localStorage.getItem('excelImportHistory');
            return stored ? JSON.parse(stored) : [];
        } catch (error) {
            console.error('❌ Erreur chargement historique:', error);
            return [];
        }
    }

    /**
     * Empreinte SHA-256 du contenu binaire du fichier (même fichier = même hash).
     */
    async computeExcelFileContentHash(file) {
        if (!file || typeof file.arrayBuffer !== 'function') return '';
        try {
            if (typeof crypto === 'undefined' || !crypto.subtle || typeof crypto.subtle.digest !== 'function') {
                return '';
            }
            const buf = await file.arrayBuffer();
            const hashBuffer = await crypto.subtle.digest('SHA-256', buf);
            const hashArray = Array.from(new Uint8Array(hashBuffer));
            return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
        } catch (e) {
            console.warn('⚠️ Impossible de calculer le hash du fichier Excel:', e);
            return '';
        }
    }

    /**
     * Dernier import identique au précédent enregistré (même type + même contenu fichier).
     */
    isDuplicateImportHistoryEntry(prev, entry) {
        if (!prev || !entry) return false;
        if (entry.type !== prev.type) return false;
        if (!entry.fileHash || !prev.fileHash) return false;
        return entry.fileHash === prev.fileHash;
    }

    /**
     * Sauvegarder l'historique des imports
     */
    saveImportHistory(entry) {
        try {
            const history = this.getImportHistory();
            const prev = history[0];
            if (this.isDuplicateImportHistoryEntry(prev, entry)) {
                return;
            }
            history.unshift(entry);
            // Garder seulement les 50 derniers imports
            const limited = history.slice(0, 50);
            localStorage.setItem('excelImportHistory', JSON.stringify(limited));
        } catch (error) {
            console.error('❌ Erreur sauvegarde historique:', error);
        }
    }

    /**
     * Supprimer une entrée de l'historique des imports
     * @param {string} id - Identifiant de l'entrée (ou idx_N pour les anciennes entrées sans id)
     */
    deleteImportHistoryEntry(id) {
        if (!id) return;
        if (!confirm('Supprimer cette entrée de l\'historique ?')) return;
        try {
            const history = this.getImportHistory();
            const filtered = history.filter((item, index) => {
                const itemId = item.id || `idx_${index}`;
                return itemId !== id;
            });
            localStorage.setItem('excelImportHistory', JSON.stringify(filtered));
            this.refreshImportHistory();
        } catch (error) {
            console.error('❌ Erreur suppression historique:', error);
            alert('Erreur lors de la suppression.');
        }
    }

    /**
     * Supprimer plusieurs entrées de l'historique (identifiants stables idx_N ou item.id)
     */
    deleteImportHistoryEntries(ids) {
        if (!ids || !ids.length) return;
        const idSet = new Set(ids.map(String));
        try {
            const history = this.getImportHistory();
            const filtered = history.filter((item, index) => {
                const itemId = String(item.id || `idx_${index}`);
                return !idSet.has(itemId);
            });
            localStorage.setItem('excelImportHistory', JSON.stringify(filtered));
            this.refreshImportHistory();
        } catch (error) {
            console.error('❌ Erreur suppression historique:', error);
            alert('Erreur lors de la suppression.');
        }
    }

    /**
     * Vider tout l'historique des imports
     */
    clearImportHistory() {
        try {
            localStorage.setItem('excelImportHistory', JSON.stringify([]));
            this.refreshImportHistory();
        } catch (error) {
            console.error('❌ Erreur vidage historique:', error);
            alert('Erreur lors de la suppression.');
        }
    }

    /**
     * Active / désactive « Supprimer la sélection » selon les cases cochées
     */
    updateImportHistoryToolbarState() {
        const container = document.getElementById('importHistory');
        if (!container) return;
        const btnSel = container.querySelector('.btn-history-delete-selected');
        if (!btnSel) return;
        const n = container.querySelectorAll('.import-history-cb:checked').length;
        btnSel.disabled = n === 0;
    }

    /**
     * Relancer un import du même type : ouvre la vue Import, pré-sélectionne le type et ouvre le sélecteur de fichier
     * @param {string} type - Type d'import (etablissements, filiales, associes, utilisateurs)
     */
    relancerImport(type) {
        if (!type) return;
        if (typeof showView === 'function') {
            showView('importExcel');
        }
        setTimeout(() => {
            const importTypeSelect = document.getElementById('importType');
            const fileInput = document.getElementById('excelFileInput');
            if (importTypeSelect) {
                importTypeSelect.value = type;
            }
            if (fileInput) {
                fileInput.value = '';
                fileInput.click();
            }
            if (typeof showNotification === 'function') {
                showNotification(`Sélectionnez un fichier pour importer des ${this.getTypeLabel(type).toLowerCase()}`, 'info', 3000);
            }
        }, 400);
    }

    /**
     * Rafraîchir l'affichage de l'historique des imports
     */
    refreshImportHistory() {
        const container = document.getElementById('importHistory');
        if (container && typeof this.generateImportHistory === 'function') {
            container.innerHTML = this.generateImportHistory();
        }
    }

    /**
     * Initialiser les événements
     */
    initImportViewEvents() {
        const historyContainer = document.getElementById('importHistory');
        if (historyContainer) {
            historyContainer.addEventListener('click', (e) => {
                const btnRelancer = e.target.closest('.btn-relancer-import');
                const btnDelete = e.target.closest('.btn-delete-history');
                const btnAll = e.target.closest('.btn-history-select-all');
                const btnNone = e.target.closest('.btn-history-select-none');
                const btnDelSel = e.target.closest('.btn-history-delete-selected');
                const btnDelAll = e.target.closest('.btn-history-delete-all');
                if (btnRelancer) {
                    const type = btnRelancer.getAttribute('data-type') || '';
                    this.relancerImport(type);
                } else if (btnDelete) {
                    const id = btnDelete.getAttribute('data-id') || '';
                    this.deleteImportHistoryEntry(id);
                } else if (btnAll) {
                    e.preventDefault();
                    historyContainer.querySelectorAll('.import-history-cb').forEach((cb) => { cb.checked = true; });
                    this.updateImportHistoryToolbarState();
                } else if (btnNone) {
                    e.preventDefault();
                    historyContainer.querySelectorAll('.import-history-cb').forEach((cb) => { cb.checked = false; });
                    this.updateImportHistoryToolbarState();
                } else if (btnDelSel) {
                    e.preventDefault();
                    if (btnDelSel.disabled) return;
                    const ids = [...historyContainer.querySelectorAll('.import-history-cb:checked')].map((cb) => cb.getAttribute('data-id')).filter(Boolean);
                    if (!ids.length) return;
                    if (!confirm(`Supprimer ${ids.length} entrée(s) sélectionnée(s) de l'historique ?`)) return;
                    this.deleteImportHistoryEntries(ids);
                } else if (btnDelAll) {
                    e.preventDefault();
                    const n = this.getImportHistory().length;
                    if (!n) return;
                    if (!confirm(`Supprimer tout l'historique (${n} entrée${n > 1 ? 's' : ''}) ? Cette action est irréversible.`)) return;
                    this.clearImportHistory();
                }
            });
            historyContainer.addEventListener('change', (e) => {
                if (e.target && e.target.classList && e.target.classList.contains('import-history-cb')) {
                    this.updateImportHistoryToolbarState();
                }
            });
        }

        // Amélioration champ "Fichier Excel" : dropzone, validation et affichage nom/taille.
        const dropzone = document.getElementById('excelFileDropzone');
        const fileInput = document.getElementById('excelFileInput');
        const statusBanner = document.getElementById('excelFileStatusBanner');
        const statusIcon = document.getElementById('excelFileStatusIcon');
        const statusLabel = document.getElementById('excelFileStatusLabel');
        const selectedNameEl = document.getElementById('excelFileSelectedName');
        const selectedSizeEl = document.getElementById('excelFileSelectedSize');
        const clearBtn = document.getElementById('excelFileClearBtn');

        const STYLE_BANNER_EMPTY = 'margin-top: 14px; padding: 16px 18px; border-radius: 14px; border: 2px dashed rgba(245, 158, 11, 0.65); background: linear-gradient(135deg, rgba(254, 243, 199, 0.95) 0%, rgba(253, 230, 138, 0.5) 100%); box-shadow: inset 0 1px 0 rgba(255,255,255,0.8); display: flex; align-items: center; justify-content: space-between; gap: 14px; flex-wrap: wrap;';
        const STYLE_BANNER_OK = 'margin-top: 14px; padding: 16px 18px; border-radius: 14px; border: 2px solid rgba(16, 185, 129, 0.55); background: linear-gradient(135deg, rgba(209, 250, 229, 0.95) 0%, rgba(167, 243, 208, 0.45) 100%); box-shadow: 0 4px 14px rgba(16, 185, 129, 0.15), inset 0 1px 0 rgba(255,255,255,0.9); display: flex; align-items: center; justify-content: space-between; gap: 14px; flex-wrap: wrap;';

        if (dropzone && fileInput) {
            function formatSize(bytes) {
                if (!isFinite(bytes) || bytes < 0) return '';
                const kb = bytes / 1024;
                if (kb < 1024) return kb.toFixed(1) + ' Ko';
                return (kb / 1024).toFixed(2) + ' Mo';
            }

            function isValidExcelFile(file) {
                if (!file || !file.name) return false;
                const name = String(file.name).toLowerCase();
                return name.endsWith('.xlsx') || name.endsWith('.xls');
            }

            function setEmpty() {
                if (statusBanner) {
                    statusBanner.className = 'excel-file-status-banner excel-file-status-banner--empty';
                    statusBanner.style.cssText = STYLE_BANNER_EMPTY;
                }
                if (statusIcon) statusIcon.textContent = '📭';
                if (statusLabel) {
                    statusLabel.textContent = 'Aucun fichier';
                    statusLabel.style.color = '#b45309';
                }
                if (selectedNameEl) {
                    selectedNameEl.textContent = 'Aucun fichier sélectionné';
                    selectedNameEl.style.color = '#92400e';
                    selectedNameEl.style.fontSize = '17px';
                }
                if (selectedSizeEl) selectedSizeEl.textContent = '';
                if (clearBtn) clearBtn.style.display = 'none';
            }

            function setFileInfo(file) {
                if (!file) return setEmpty();
                if (statusBanner) {
                    statusBanner.className = 'excel-file-status-banner excel-file-status-banner--ready';
                    statusBanner.style.cssText = STYLE_BANNER_OK;
                }
                if (statusIcon) statusIcon.textContent = '✅';
                if (statusLabel) {
                    statusLabel.textContent = 'Fichier prêt';
                    statusLabel.style.color = '#047857';
                }
                if (selectedNameEl) {
                    selectedNameEl.textContent = file.name || 'Fichier sélectionné';
                    selectedNameEl.style.color = '#065f46';
                    selectedNameEl.style.fontSize = '17px';
                }
                if (selectedSizeEl) selectedSizeEl.textContent = formatSize(file.size) ? ('Taille : ' + formatSize(file.size)) : '';
                if (clearBtn) clearBtn.style.display = 'inline-flex';
            }

            dropzone.addEventListener('click', () => fileInput.click());
            dropzone.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    fileInput.click();
                }
            });

            fileInput.addEventListener('change', () => {
                const file = fileInput.files && fileInput.files.length > 0 ? fileInput.files[0] : null;
                if (!file) return setEmpty();
                if (!isValidExcelFile(file)) {
                    setEmpty();
                    if (typeof showNotification === 'function') {
                        showNotification('Le fichier doit être au format .xlsx ou .xls.', 'warning', 4000);
                    } else {
                        alert('Le fichier doit être au format .xlsx ou .xls.');
                    }
                    fileInput.value = '';
                    return;
                }
                setFileInfo(file);
            });

            if (clearBtn) {
                clearBtn.addEventListener('click', (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    fileInput.value = '';
                    setEmpty();
                });
            }

            // Drag & Drop
            ['dragenter', 'dragover'].forEach((evtName) => {
                dropzone.addEventListener(evtName, (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    dropzone.style.borderColor = 'rgba(37,99,235,0.65)';
                    dropzone.style.background = 'rgba(37,99,235,0.07)';
                });
            });
            ['dragleave', 'drop'].forEach((evtName) => {
                dropzone.addEventListener(evtName, (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    dropzone.style.borderColor = 'rgba(37,99,235,0.35)';
                    dropzone.style.background = 'rgba(37,99,235,0.04)';
                });
            });

            dropzone.addEventListener('drop', (e) => {
                e.preventDefault();
                e.stopPropagation();
                const files = e.dataTransfer && e.dataTransfer.files ? e.dataTransfer.files : null;
                const file = files && files.length > 0 ? files[0] : null;
                if (!file) return setEmpty();
                if (!isValidExcelFile(file)) {
                    setEmpty();
                    if (typeof showNotification === 'function') {
                        showNotification('Le fichier doit être au format .xlsx ou .xls.', 'warning', 4000);
                    } else {
                        alert('Le fichier doit être au format .xlsx ou .xls.');
                    }
                    return;
                }

                try {
                    const dt = new DataTransfer();
                    dt.items.add(file);
                    fileInput.files = dt.files;
                    setFileInfo(file);
                } catch (_) {
                    // Fallback : on ne peut pas toujours assigner fileInput.files.
                    setEmpty();
                    if (typeof showNotification === 'function') {
                        showNotification('Déposez le fichier via le bouton (drag&drop non supporté ici).', 'warning', 4500);
                    }
                }
            });

            // Etat initial
            setEmpty();
        }
    }
}

// ============================================
// INSTANCE GLOBALE
// ============================================

const excelImportManager = new ExcelImportManager();
window.excelImportManager = excelImportManager;

console.log('✅ ExcelImportManager prêt');



