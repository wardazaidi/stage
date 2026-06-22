/**
 * ============================================
 * 📄 EXPORT MANAGER - VERSION 2.0.0
 * Gestion complète des exports (PDF, Excel, JSON)
 * ============================================
 */

class ExportManager {
    constructor() {
        this.version = '2.0.0';
        console.log('✅ ExportManager initialisé');
    }

    /**
     * Formater une date en français
     */
    formatDateFr(date) {
        if (!date) return 'Non renseigné';
        const d = new Date(date);
        return d.toLocaleDateString('fr-FR', { 
            day: '2-digit', 
            month: '2-digit', 
            year: 'numeric' 
        });
    }

    /**
     * Formater un nombre avec séparateurs
     */
    formatNumber(num) {
        if (num === null || num === undefined || num === '') return 'Non renseigné';
        return new Intl.NumberFormat('fr-FR').format(num);
    }

    /**
     * Obtenir les données complètes d'un utilisateur
     */
    getFullData(adminId) {
        if (!adminId) {
            const currentAdmin = dataManager.getCurrentAdministrateur();
            if (!currentAdmin) return null;
            adminId = currentAdmin.id;
        }
        return dataManager.exportData(adminId);
    }

    // ============================================
    // EXPORT JSON
    // ============================================

    /**
     * Exporter les données en JSON
     */
    exportJSON(adminId = null, filename = null) {
        const data = this.getFullData(adminId);
        if (!data) {
            console.error('❌ Impossible d\'exporter : données non disponibles');
            return false;
        }

        const json = JSON.stringify(data, null, 2);
        const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename || `export_${data.username}_${new Date().toISOString().split('T')[0]}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);

        console.log('✅ Export JSON réussi');
        return true;
    }

    // ============================================
    // EXPORT PDF
    // ============================================

    /**
     * Exporter en PDF (nécessite jsPDF)
     */
    exportPDF(adminId = null, type = 'complet') {
        // Vérifier si jsPDF est disponible
        if (typeof window.jspdf === 'undefined' && typeof window.jsPDF === 'undefined') {
            console.error('❌ jsPDF non disponible. Chargement...');
            this.loadJSPDF().then(() => {
                this.exportPDF(adminId, type);
            }).catch(err => {
                console.error('❌ Impossible de charger jsPDF:', err);
                if (typeof NotificationManager !== 'undefined' && NotificationManager.createNotification) {
                    NotificationManager.createNotification({
                        message: 'Erreur : Bibliothèque PDF non disponible. Veuillez vérifier votre connexion internet.',
                        type: 'error',
                        duration: 5000
                    });
                }
            });
            return;
        }

        const data = this.getFullData(adminId);
        if (!data) {
            console.error('❌ Impossible d\'exporter : données non disponibles');
            return false;
        }

        const JSPDF = window.jsPDF || window.jspdf.jsPDF;
        const doc = new JSPDF({
            orientation: 'portrait',
            unit: 'mm',
            format: 'a4'
        });

        try {
            switch(type) {
                case 'complet':
                    this.generatePDFComplet(doc, data);
                    break;
                case 'societe':
                    this.generatePDFSociete(doc, data);
                    break;
                case 'exercice':
                    this.generatePDFExercice(doc, data);
                    break;
                case 'diagnostic':
                    this.generatePDFDiagnostic(doc, data);
                    break;
                default:
                    this.generatePDFComplet(doc, data);
            }

            const filename = `export_${data.username}_${type}_${new Date().toISOString().split('T')[0]}.pdf`;
            doc.save(filename);
            console.log('✅ Export PDF réussi');
            return true;
        } catch (error) {
            console.error('❌ Erreur génération PDF:', error);
            if (typeof NotificationManager !== 'undefined' && NotificationManager.createNotification) {
                NotificationManager.createNotification({
                    message: 'Erreur lors de la génération du PDF : ' + error.message,
                    type: 'error',
                    duration: 5000
                });
            }
            return false;
        }
    }

    /**
     * Générer PDF complet
     */
    generatePDFComplet(doc, data) {
        let y = 20;
        const pageWidth = doc.internal.pageSize.getWidth();
        const margin = 20;
        const maxWidth = pageWidth - (margin * 2);

        // En-tête
        doc.setFontSize(20);
        doc.setFont(undefined, 'bold');
        doc.text('Rapport Complet', margin, y);
        y += 10;

        doc.setFontSize(12);
        doc.setFont(undefined, 'normal');
        doc.text(`Utilisateur : ${data.username}`, margin, y);
        y += 5;
        doc.text(`Date d'export : ${new Date().toLocaleDateString('fr-FR')}`, margin, y);
        y += 15;

        // Profil
        if (data.dirigeant) {
            y = this.addSectionPDF(doc, '👤 Profil Dirigeant', y, margin, maxWidth);
            y = this.addFieldPDF(doc, 'Nom complet', `${data.dirigeant.prenom || ''} ${data.dirigeant.nom || ''}`, y, margin, maxWidth);
            y = this.addFieldPDF(doc, 'Email', data.dirigeant.email || 'Non renseigné', y, margin, maxWidth);
            y = this.addFieldPDF(doc, 'Téléphone', data.dirigeant.telephone || 'Non renseigné', y, margin, maxWidth);
            y += 10;
        }

        // Société
        if (data.societe) {
            y = this.checkPageBreak(doc, y, 50);
            y = this.addSectionPDF(doc, '🏢 Informations Société', y, margin, maxWidth);
            
            if (data.societe.juridique) {
                y = this.addFieldPDF(doc, 'Raison sociale', (data.societe.juridique.raisonSociale && typeof formatRaisonSociale === 'function') ? formatRaisonSociale(data.societe.juridique.raisonSociale) : (data.societe.juridique.raisonSociale ? String(data.societe.juridique.raisonSociale).trim().toUpperCase() : '') || 'Non renseigné', y, margin, maxWidth);
                y = this.addFieldPDF(doc, 'Forme juridique', data.societe.juridique.formeJuridique || 'Non renseigné', y, margin, maxWidth);
                y = this.addFieldPDF(doc, 'SIRET', data.societe.juridique.siret || 'Non renseigné', y, margin, maxWidth);
                y = this.addFieldPDF(doc, 'Capital', this.formatNumber(data.societe.juridique.capital) + ' €', y, margin, maxWidth);
            }
            y += 10;
        }

        // Exercices
        if (data.societe && data.societe.exercices && data.societe.exercices.length > 0) {
            y = this.checkPageBreak(doc, y, 50);
            y = this.addSectionPDF(doc, '📊 EXERCICES', y, margin, maxWidth);
            
            data.societe.exercices.forEach((exercice, index) => {
                y = this.checkPageBreak(doc, y, 40);
                doc.setFontSize(11);
                doc.setFont(undefined, 'bold');
                doc.text(`Exercice ${index + 1} : ${exercice.codeExercice || 'N/A'}`, margin, y);
                y += 6;
                doc.setFont(undefined, 'normal');
                y = this.addFieldPDF(doc, 'Date début', this.formatDateFr(exercice.dateDebut), y, margin, maxWidth);
                y = this.addFieldPDF(doc, 'Date fin', this.formatDateFr(exercice.dateFin), y, margin, maxWidth);
                y = this.addFieldPDF(doc, 'Statut', exercice.estCloture ? 'Clôturé' : 'Ouvert', y, margin, maxWidth);
                y = this.addFieldPDF(doc, 'Actif', exercice.estActif ? 'Oui' : 'Non', y, margin, maxWidth);
                y += 5;
            });
        }

        // Pied de page
        const totalPages = doc.internal.pages.length - 1;
        for (let i = 1; i <= totalPages; i++) {
            doc.setPage(i);
            doc.setFontSize(8);
            doc.text(`Page ${i} / ${totalPages}`, pageWidth - margin - 20, doc.internal.pageSize.getHeight() - 10);
            doc.text(`Export généré le ${new Date().toLocaleDateString('fr-FR')}`, margin, doc.internal.pageSize.getHeight() - 10);
        }
    }

    /**
     * Générer PDF société uniquement
     */
    generatePDFSociete(doc, data) {
        let y = 20;
        const pageWidth = doc.internal.pageSize.getWidth();
        const margin = 20;
        const maxWidth = pageWidth - (margin * 2);

        // En-tête
        doc.setFontSize(20);
        doc.setFont(undefined, 'bold');
        doc.text('Fiche Société', margin, y);
        y += 15;

        if (data.societe && data.societe.juridique) {
            const j = data.societe.juridique;
            doc.setFontSize(12);
            doc.setFont(undefined, 'normal');
            
            y = this.addFieldPDF(doc, 'Raison sociale', (j.raisonSociale && typeof formatRaisonSociale === 'function') ? formatRaisonSociale(j.raisonSociale) : (j.raisonSociale ? String(j.raisonSociale).trim().toUpperCase() : '') || 'Non renseigné', y, margin, maxWidth);
            y = this.addFieldPDF(doc, 'Forme juridique', j.formeJuridique || 'Non renseigné', y, margin, maxWidth);
            y = this.addFieldPDF(doc, 'SIRET', j.siret || 'Non renseigné', y, margin, maxWidth);
            y = this.addFieldPDF(doc, 'Capital', this.formatNumber(j.capital) + ' €', y, margin, maxWidth);
            y = this.addFieldPDF(doc, 'Adresse', j.adresse || 'Non renseigné', y, margin, maxWidth);
            y = this.addFieldPDF(doc, 'Code postal', j.codePostal || 'Non renseigné', y, margin, maxWidth);
            y = this.addFieldPDF(doc, 'Ville', j.ville || 'Non renseigné', y, margin, maxWidth);
        }

        // Pied de page
        doc.setFontSize(8);
        doc.text(`Export généré le ${new Date().toLocaleDateString('fr-FR')}`, margin, doc.internal.pageSize.getHeight() - 10);
    }

    /**
     * Générer PDF exercice
     */
    generatePDFExercice(doc, data) {
        const currentAdmin = dataManager.getCurrentAdministrateur();
        if (!currentAdmin || !currentAdmin.societe || !currentAdmin.societe.exerciceActif) {
            if (typeof NotificationManager !== 'undefined' && NotificationManager.createNotification) {
                NotificationManager.createNotification({
                    message: 'Aucun exercice actif',
                    type: 'warning',
                    duration: 4000
                });
            }
            return;
        }

        const exerciceId = currentAdmin.societe.exerciceActif;
        const exercice = currentAdmin.societe.exercices.find(e => e.id === exerciceId);
        if (!exercice) {
            if (typeof NotificationManager !== 'undefined' && NotificationManager.createNotification) {
                NotificationManager.createNotification({
                    message: 'Exercice non trouvé',
                    type: 'warning',
                    duration: 4000
                });
            }
            return;
        }

        let y = 20;
        const pageWidth = doc.internal.pageSize.getWidth();
        const margin = 20;
        const maxWidth = pageWidth - (margin * 2);

        // En-tête
        doc.setFontSize(20);
        doc.setFont(undefined, 'bold');
        doc.text(`Exercice ${exercice.codeExercice}`, margin, y);
        y += 15;

        doc.setFontSize(12);
        doc.setFont(undefined, 'normal');
        y = this.addFieldPDF(doc, 'Code', exercice.codeExercice || 'N/A', y, margin, maxWidth);
        y = this.addFieldPDF(doc, 'Date début', this.formatDateFr(exercice.dateDebut), y, margin, maxWidth);
        y = this.addFieldPDF(doc, 'Date fin', this.formatDateFr(exercice.dateFin), y, margin, maxWidth);
        y = this.addFieldPDF(doc, 'Statut', exercice.estCloture ? 'Clôturé' : 'Ouvert', y, margin, maxWidth);
        y = this.addFieldPDF(doc, 'Actif', exercice.estActif ? 'Oui' : 'Non', y, margin, maxWidth);

        // Ajouter la liste de toutes les sociétés avec leurs dates d'exercice (exercice actif par société)
        let societes = [];
        try {
            societes = (typeof currentAdmin.getSocietes === 'function') ? currentAdmin.getSocietes() : (Array.isArray(currentAdmin.societes) ? currentAdmin.societes : []);
        } catch (_) {
            societes = [];
        }
        y = this.addSectionPDF(doc, '🏢 Sociétés — Période d’exercice', y, margin, maxWidth);
        societes.forEach((s) => {
            if (!s) return;
            const exSoc = typeof s.getExerciceActif === 'function' ? s.getExerciceActif() : null;
            const label = (s.raisonSociale && String(s.raisonSociale).trim())
                ? (typeof formatRaisonSociale === 'function' ? formatRaisonSociale(s.raisonSociale) : String(s.raisonSociale).trim().toUpperCase())
                : ((s.siret && String(s.siret).trim()) ? String(s.siret).trim() : (s.codeInterne || 'Société'));

            y = this.checkPageBreak(doc, y, 18);
            doc.setFontSize(10);
            doc.setFont(undefined, 'bold');
            doc.text(label, margin, y);
            y += 6;

            const d1 = exSoc?.dateDebut ? this.formatDateFr(exSoc.dateDebut) : 'N/A';
            const d2 = exSoc?.dateFin ? this.formatDateFr(exSoc.dateFin) : 'N/A';
            doc.setFont(undefined, 'normal');
            doc.setFontSize(10);
            doc.text(`Exercice : ${d1} → ${d2}`, margin, y);
            y += 10;
        });

        // Pied de page
        doc.setFontSize(8);
        doc.text(`Export généré le ${new Date().toLocaleDateString('fr-FR')}`, margin, doc.internal.pageSize.getHeight() - 10);
    }

    /**
     * Générer PDF diagnostic
     */
    generatePDFDiagnostic(doc, data) {
        let y = 20;
        const pageWidth = doc.internal.pageSize.getWidth();
        const margin = 20;
        const maxWidth = pageWidth - (margin * 2);

        // En-tête
        doc.setFontSize(20);
        doc.setFont(undefined, 'bold');
        doc.text('Rapport de Diagnostic', margin, y);
        y += 15;

        // Ici, on pourrait intégrer les résultats du diagnostic
        doc.setFontSize(12);
        doc.setFont(undefined, 'normal');
        doc.text('Diagnostic complet des données', margin, y);
        y += 10;
        doc.text('(À compléter avec les données du diagnostic)', margin, y);

        // Pied de page
        doc.setFontSize(8);
        doc.text(`Export généré le ${new Date().toLocaleDateString('fr-FR')}`, margin, doc.internal.pageSize.getHeight() - 10);
    }

    /**
     * Ajouter une section dans le PDF
     */
    addSectionPDF(doc, title, y, margin, maxWidth) {
        y = this.checkPageBreak(doc, y, 20);
        doc.setFontSize(14);
        doc.setFont(undefined, 'bold');
        doc.text(title, margin, y);
        y += 8;
        doc.setDrawColor(200, 200, 200);
        doc.line(margin, y, margin + maxWidth, y);
        y += 8;
        return y;
    }

    /**
     * Ajouter un champ dans le PDF
     */
    addFieldPDF(doc, label, value, y, margin, maxWidth) {
        y = this.checkPageBreak(doc, y, 10);
        doc.setFontSize(10);
        doc.setFont(undefined, 'bold');
        const labelWidth = doc.getTextWidth(label + ' : ');
        doc.text(label + ' : ', margin, y);
        doc.setFont(undefined, 'normal');
        const valueText = String(value || 'Non renseigné');
        const lines = doc.splitTextToSize(valueText, maxWidth - labelWidth - 5);
        doc.text(lines, margin + labelWidth, y);
        y += lines.length * 5 + 2;
        return y;
    }

    /**
     * Vérifier et ajouter une nouvelle page si nécessaire
     */
    checkPageBreak(doc, y, requiredSpace) {
        const pageHeight = doc.internal.pageSize.getHeight();
        if (y + requiredSpace > pageHeight - 20) {
            doc.addPage();
            return 20;
        }
        return y;
    }

    /**
     * Charger jsPDF depuis CDN
     */
    loadJSPDF() {
        return new Promise((resolve, reject) => {
            if (typeof window.jsPDF !== 'undefined' || typeof window.jspdf !== 'undefined') {
                resolve();
                return;
            }

            const script = document.createElement('script');
            script.src = 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js';
            script.onload = () => {
                console.log('✅ jsPDF chargé');
                resolve();
            };
            script.onerror = () => {
                reject(new Error('Impossible de charger jsPDF'));
            };
            document.head.appendChild(script);
        });
    }

    // ============================================
    // EXPORT EXCEL
    // ============================================

    /**
     * Exporter en Excel (nécessite SheetJS)
     */
    exportExcel(adminId = null, type = 'complet') {
        // Vérifier si SheetJS est disponible
        if (typeof window.XLSX === 'undefined') {
            console.error('❌ SheetJS non disponible. Chargement...');
            this.loadSheetJS().then(() => {
                this.exportExcel(adminId, type);
            }).catch(err => {
                console.error('❌ Impossible de charger SheetJS:', err);
                alert('Erreur : Bibliothèque Excel non disponible. Veuillez vérifier votre connexion internet.');
            });
            return;
        }

        const data = this.getFullData(adminId);
        if (!data) {
            console.error('❌ Impossible d\'exporter : données non disponibles');
            return false;
        }

        try {
            const workbook = window.XLSX.utils.book_new();

            switch(type) {
                case 'complet':
                    this.addSheetProfil(workbook, data);
                    this.addSheetSociete(workbook, data);
                    this.addSheetExercices(workbook, data);
                    break;
                case 'societe':
                    this.addSheetSociete(workbook, data);
                    break;
                case 'exercices':
                    this.addSheetExercices(workbook, data);
                    break;
                default:
                    this.addSheetProfil(workbook, data);
                    this.addSheetSociete(workbook, data);
                    this.addSheetExercices(workbook, data);
            }

            const filename = `export_${data.username}_${type}_${new Date().toISOString().split('T')[0]}.xlsx`;
            window.XLSX.writeFile(workbook, filename);
            console.log('✅ Export Excel réussi');
            return true;
        } catch (error) {
            console.error('❌ Erreur génération Excel:', error);
            alert('Erreur lors de la génération du fichier Excel : ' + error.message);
            return false;
        }
    }

    /**
     * Ajouter feuille Profil
     */
    addSheetProfil(workbook, data) {
        const rows = [];
        rows.push(['PROFIL DIRIGEANT']);
        rows.push([]);
        
        if (data.dirigeant) {
            rows.push(['Nom', data.dirigeant.nom || '']);
            rows.push(['Prénom', data.dirigeant.prenom || '']);
            rows.push(['Email', data.dirigeant.email || '']);
            rows.push(['Téléphone', data.dirigeant.telephone || '']);
        }

        const ws = window.XLSX.utils.aoa_to_sheet(rows);
        window.XLSX.utils.book_append_sheet(workbook, ws, 'Profil');
    }

    /**
     * Ajouter feuille Société
     */
    addSheetSociete(workbook, data) {
        const rows = [];
        rows.push(['INFORMATIONS SOCIÉTÉ']);
        rows.push([]);

        if (data.societe && data.societe.juridique) {
            const j = data.societe.juridique;
            rows.push(['Raison sociale', j.raisonSociale || '']);
            rows.push(['Forme juridique', j.formeJuridique || '']);
            rows.push(['SIRET', j.siret || '']);
            rows.push(['Capital', j.capital || '']);
            rows.push(['Adresse', j.adresse || '']);
            rows.push(['Code postal', j.codePostal || '']);
            rows.push(['Ville', j.ville || '']);
        }

        if (data.societe && data.societe.social) {
            rows.push([]);
            rows.push(['DONNÉES SOCIALES']);
            const s = data.societe.social;
            rows.push(['URSSAF', s.urssaf || '']);
            rows.push(['Convention collective', s.conventionCollective || '']);
            rows.push(['Nombre de salariés', s.nombreSalaries || '']);
        }

        if (data.societe && data.societe.fiscal) {
            rows.push([]);
            rows.push(['DONNÉES FISCALES']);
            const f = data.societe.fiscal;
            rows.push(['TVA intracommunautaire', f.tvaIntracommunautaire || '']);
            rows.push(['Régime fiscal', f.regimeFiscal || '']);
            rows.push(['Régime TVA', f.regimeTVA || '']);
        }

        const ws = window.XLSX.utils.aoa_to_sheet(rows);
        window.XLSX.utils.book_append_sheet(workbook, ws, 'Société');
    }

    /**
     * Ajouter feuille Exercices
     */
    addSheetExercices(workbook, data) {
        const rows = [];
        rows.push(['Code', 'Date début', 'Date fin', 'Statut', 'Actif']);

        if (data.societe && data.societe.exercices) {
            data.societe.exercices.forEach(exercice => {
                rows.push([
                    exercice.codeExercice || '',
                    this.formatDateFr(exercice.dateDebut),
                    this.formatDateFr(exercice.dateFin),
                    exercice.estCloture ? 'Clôturé' : 'Ouvert',
                    exercice.estActif ? 'Oui' : 'Non'
                ]);
            });
        }

        const ws = window.XLSX.utils.aoa_to_sheet(rows);
        window.XLSX.utils.book_append_sheet(workbook, ws, 'EXERCICES');
    }

    /**
     * Charger SheetJS depuis CDN
     */
    loadSheetJS() {
        return new Promise((resolve, reject) => {
            if (typeof window.XLSX !== 'undefined') {
                resolve();
                return;
            }

            const script = document.createElement('script');
            script.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';
            script.onload = () => {
                console.log('✅ SheetJS chargé');
                resolve();
            };
            script.onerror = () => {
                reject(new Error('Impossible de charger SheetJS'));
            };
            document.head.appendChild(script);
        });
    }

    // ============================================
    // INTERFACE UTILISATEUR
    // ============================================

    /**
     * Générer le HTML de la vue Export
     */
    generateExportViewHTML() {
        const admin = typeof currentAdmin !== 'undefined' ? currentAdmin : dataManager.getCurrentAdministrateur();
        if (!admin) {
            return '<div class="card"><div class="card-body"><p>Aucune donnée disponible</p></div></div>';
        }

        const societe = admin.societe;
        const exercice = societe ? societe.getExerciceActif() : null;
        const juridique = exercice?.juridique || {};
        const raisonSociale = (juridique.raisonSociale && typeof formatRaisonSociale === 'function') ? formatRaisonSociale(juridique.raisonSociale) : (juridique.raisonSociale ? String(juridique.raisonSociale).trim().toUpperCase() : '') || 'Non renseigné';

        return `
            <!-- En-tête -->
            <div class="export-view-header" style="background: linear-gradient(135deg, #4f46e5 0%, #7c3aed 50%, #a855f7 100%); padding: 28px 32px; border-radius: 20px; margin-bottom: 32px; box-shadow: 0 10px 40px rgba(79, 70, 229, 0.25); color: white; position: relative; overflow: hidden; width: 100%; box-sizing: border-box;">
                <div style="position: absolute; top: -60px; right: -60px; width: 220px; height: 220px; background: rgba(255,255,255,0.08); border-radius: 50%;"></div>
                <div style="position: absolute; bottom: -40px; left: -40px; width: 180px; height: 180px; background: rgba(255,255,255,0.06); border-radius: 50%;"></div>
                <div style="display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 20px; position: relative; z-index: 1;">
                    <div style="display: flex; align-items: center; gap: 20px;">
                        <div style="width: 64px; height: 64px; background: rgba(255,255,255,0.2); border-radius: 16px; display: flex; align-items: center; justify-content: center; font-size: 32px; backdrop-filter: blur(8px);">📥</div>
                        <div>
                            <h3 style="margin: 0 0 6px 0; font-size: 26px; font-weight: 800; text-shadow: 0 2px 4px rgba(0,0,0,0.1);">Exporter les données</h3>
                            <p style="margin: 0; font-size: 14px; opacity: 0.95;">PDF, Excel ou JSON — sauvegarde, partage et analyse</p>
                            ${raisonSociale && raisonSociale !== 'Non renseigné' ? `<p style="margin: 8px 0 0 0; font-size: 13px; opacity: 0.9;">Export pour : <strong>${raisonSociale}</strong></p>` : ''}
                        </div>
                    </div>
                    <span style="background: rgba(255,255,255,0.2); padding: 8px 14px; border-radius: 12px; font-size: 13px; font-weight: 600;">Sauvegarde & partage</span>
                </div>
            </div>

            <!-- Options d'export -->
            <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 24px; margin-bottom: 32px; width: 100%;">
                <!-- Export PDF -->
                <div class="card" style="border: none; border-radius: 16px; box-shadow: 0 4px 20px rgba(239, 68, 68, 0.12); overflow: hidden; border-top: 4px solid #ef4444;">
                    <div class="card-header" style="background: linear-gradient(135deg, rgba(239, 68, 68, 0.08) 0%, rgba(220, 38, 38, 0.06) 100%); padding: 20px 24px; border-bottom: 1px solid rgba(239, 68, 68, 0.15);">
                        <h4 style="display: flex; align-items: center; gap: 12px; margin: 0; font-size: 18px; font-weight: 700; color: #991b1b;">
                            <span style="font-size: 28px;">📄</span>
                            <span>Export PDF</span>
                        </h4>
                    </div>
                    <div class="card-body" style="padding: 24px;">
                        <p style="color: var(--text-secondary); margin-bottom: 20px; font-size: 14px; line-height: 1.6;">
                            Rapports PDF professionnels avec mise en page soignée et toutes vos données.
                        </p>
                        <div style="display: flex; flex-direction: column; gap: 12px;">
                            <button class="btn btn-primary" onclick="exportManager.exportPDF(null, 'complet')" style="width: 100%; justify-content: center; padding: 12px 16px; border-radius: 12px; font-weight: 600;">
                                📄 Rapport complet
                            </button>
                            <button class="btn btn-outline" onclick="exportManager.exportPDF(null, 'societe')" style="width: 100%; justify-content: center; padding: 12px 16px; border-radius: 12px;">
                                🏢 Fiche société
                            </button>
                            <button class="btn btn-outline" onclick="exportManager.exportPDF(null, 'exercice')" style="width: 100%; justify-content: center; padding: 12px 16px; border-radius: 12px;">
                                📊 Rapport exercice
                            </button>
                            <button class="btn btn-outline" onclick="exportManager.exportPDF(null, 'diagnostic')" style="width: 100%; justify-content: center; padding: 12px 16px; border-radius: 12px;">
                                🔍 Diagnostic
                            </button>
                        </div>
                    </div>
                </div>

                <!-- Export Excel -->
                <div class="card" style="border: none; border-radius: 16px; box-shadow: 0 4px 20px rgba(16, 185, 129, 0.12); overflow: hidden; border-top: 4px solid #10b981;">
                    <div class="card-header" style="background: linear-gradient(135deg, rgba(16, 185, 129, 0.08) 0%, rgba(5, 150, 105, 0.06) 100%); padding: 20px 24px; border-bottom: 1px solid rgba(16, 185, 129, 0.15);">
                        <h4 style="display: flex; align-items: center; gap: 12px; margin: 0; font-size: 18px; font-weight: 700; color: #065f46;">
                            <span style="font-size: 28px;">📊</span>
                            <span>Export Excel</span>
                        </h4>
                    </div>
                    <div class="card-body" style="padding: 24px;">
                        <p style="color: var(--text-secondary); margin-bottom: 20px; font-size: 14px; line-height: 1.6;">
                            Fichier Excel structuré avec plusieurs feuilles pour analyse ou archivage.
                        </p>
                        <button class="btn btn-success" onclick="exportManager.exportExcel(null, 'complet')" style="width: 100%; justify-content: center; padding: 12px 16px; border-radius: 12px; font-weight: 600;">
                            📊 Exporter en Excel
                        </button>
                    </div>
                </div>

                <!-- Export JSON -->
                <div class="card" style="border: none; border-radius: 16px; box-shadow: 0 4px 20px rgba(59, 130, 246, 0.12); overflow: hidden; border-top: 4px solid #3b82f6;">
                    <div class="card-header" style="background: linear-gradient(135deg, rgba(59, 130, 246, 0.08) 0%, rgba(37, 99, 235, 0.06) 100%); padding: 20px 24px; border-bottom: 1px solid rgba(59, 130, 246, 0.15);">
                        <h4 style="display: flex; align-items: center; gap: 12px; margin: 0; font-size: 18px; font-weight: 700; color: #1e40af;">
                            <span style="font-size: 28px;">💾</span>
                            <span>Export JSON</span>
                        </h4>
                    </div>
                    <div class="card-body" style="padding: 24px;">
                        <p style="color: var(--text-secondary); margin-bottom: 20px; font-size: 14px; line-height: 1.6;">
                            Sauvegarde complète au format JSON pour backup ou restauration. Fonctionne hors ligne.
                        </p>
                        <button class="btn btn-primary" onclick="exportManager.exportJSON()" style="width: 100%; justify-content: center; padding: 12px 16px; border-radius: 12px; font-weight: 600;">
                            💾 Exporter en JSON
                        </button>
                    </div>
                </div>
            </div>

            <!-- Informations -->
            <details class="card" style="border: 1px solid var(--border-color); border-radius: 16px; overflow: hidden; width: 100%; box-sizing: border-box;">
                <summary style="padding: 20px 24px; background: linear-gradient(135deg, rgba(245, 158, 11, 0.06) 0%, rgba(217, 119, 6, 0.06) 100%); cursor: pointer; font-weight: 700; font-size: 16px; display: flex; align-items: center; gap: 10px; list-style: none; border-top: 4px solid #f59e0b;">
                    <span style="font-size: 20px;">ℹ️</span>
                    <span>Informations sur les formats d'export</span>
                </summary>
                <div style="padding: 24px; border-top: 1px solid var(--border-color);">
                    <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 24px;">
                        <div style="padding: 16px; background: #fef2f2; border-radius: 12px; border-left: 4px solid #ef4444;">
                            <div style="font-weight: 700; margin-bottom: 10px; color: #991b1b;">📄 PDF</div>
                            <ul style="margin: 0; padding-left: 18px; font-size: 13px; color: var(--text-secondary); line-height: 2;">
                                <li>Rapports professionnels</li>
                                <li>Mise en page soignée</li>
                                <li>Plusieurs types disponibles</li>
                            </ul>
                        </div>
                        <div style="padding: 16px; background: #f0fdf4; border-radius: 12px; border-left: 4px solid #10b981;">
                            <div style="font-weight: 700; margin-bottom: 10px; color: #065f46;">📊 Excel</div>
                            <ul style="margin: 0; padding-left: 18px; font-size: 13px; color: var(--text-secondary); line-height: 2;">
                                <li>Données structurées</li>
                                <li>Plusieurs feuilles</li>
                                <li>Formatage automatique</li>
                            </ul>
                        </div>
                        <div style="padding: 16px; background: #eff6ff; border-radius: 12px; border-left: 4px solid #3b82f6;">
                            <div style="font-weight: 700; margin-bottom: 10px; color: #1e40af;">💾 JSON</div>
                            <ul style="margin: 0; padding-left: 18px; font-size: 13px; color: var(--text-secondary); line-height: 2;">
                                <li>Sauvegarde complète</li>
                                <li>Restauration possible</li>
                                <li>Fonctionne hors ligne</li>
                            </ul>
                        </div>
                    </div>
                </div>
            </details>
        `;
    }

    /**
     * Initialiser les événements de la vue Export
     */
    initExportViewEvents() {
        // Les événements sont déjà dans le HTML via onclick
    }

    /**
     * Afficher le modal d'export
     */
    showExportModal() {
        const modalHtml = `
            <div class="modal-overlay" id="exportModal" onclick="closeModal('exportModal')">
                <div class="modal" style="max-width: 600px;" onclick="event.stopPropagation()">
                    <div class="modal-header">
                        <h3>📥 Exporter les Données</h3>
                        <button class="modal-close" onclick="closeModal('exportModal')">×</button>
                    </div>
                    <div class="modal-body" style="padding: 24px;">
                        <div style="margin-bottom: 24px;">
                            <h4 style="font-size: 14px; font-weight: 600; color: var(--text-secondary); margin-bottom: 12px; text-transform: uppercase; letter-spacing: 0.5px;">
                                Format d'export
                            </h4>
                            <div style="display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 12px;">
                                <button class="btn btn-outline" onclick="exportManager.exportJSON()" style="display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 16px;">
                                    <span style="font-size: 32px;">📄</span>
                                    <span style="font-weight: 600;">JSON</span>
                                    <span style="font-size: 11px; color: var(--text-secondary);">Données brutes</span>
                                </button>
                                <button class="btn btn-outline" onclick="exportManager.exportPDF(null, 'complet')" style="display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 16px;">
                                    <span style="font-size: 32px;">📕</span>
                                    <span style="font-weight: 600;">PDF</span>
                                    <span style="font-size: 11px; color: var(--text-secondary);">Rapport complet</span>
                                </button>
                                <button class="btn btn-outline" onclick="exportManager.exportExcel(null, 'complet')" style="display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 16px;">
                                    <span style="font-size: 32px;">📊</span>
                                    <span style="font-weight: 600;">Excel</span>
                                    <span style="font-size: 11px; color: var(--text-secondary);">Tableur</span>
                                </button>
                            </div>
                        </div>

                        <div style="margin-bottom: 24px;">
                            <h4 style="font-size: 14px; font-weight: 600; color: var(--text-secondary); margin-bottom: 12px; text-transform: uppercase; letter-spacing: 0.5px;">
                                Types de rapports PDF
                            </h4>
                            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px;">
                                <button class="btn btn-outline" onclick="exportManager.exportPDF(null, 'societe')" style="display: flex; align-items: center; gap: 10px; padding: 12px;">
                                    <span style="font-size: 20px;">🏢</span>
                                    <div style="text-align: left;">
                                        <div style="font-weight: 600;">Fiche Société</div>
                                        <div style="font-size: 11px; color: var(--text-secondary);">Informations société</div>
                                    </div>
                                </button>
                                <button class="btn btn-outline" onclick="exportManager.exportPDF(null, 'exercice')" style="display: flex; align-items: center; gap: 10px; padding: 12px;">
                                    <span style="font-size: 20px;">📊</span>
                                    <div style="text-align: left;">
                                        <div style="font-weight: 600;">Exercice Actif</div>
                                        <div style="font-size: 11px; color: var(--text-secondary);">Détails exercice</div>
                                    </div>
                                </button>
                                <button class="btn btn-outline" onclick="exportManager.exportPDF(null, 'diagnostic')" style="display: flex; align-items: center; gap: 10px; padding: 12px;">
                                    <span style="font-size: 20px;">🔍</span>
                                    <div style="text-align: left;">
                                        <div style="font-weight: 600;">Diagnostic</div>
                                        <div style="font-size: 11px; color: var(--text-secondary);">Rapport diagnostic</div>
                                    </div>
                                </button>
                                <button class="btn btn-outline" onclick="exportManager.exportPDF(null, 'complet')" style="display: flex; align-items: center; gap: 10px; padding: 12px;">
                                    <span style="font-size: 20px;">📋</span>
                                    <div style="text-align: left;">
                                        <div style="font-weight: 600;">Rapport Complet</div>
                                        <div style="font-size: 11px; color: var(--text-secondary);">Toutes les données</div>
                                    </div>
                                </button>
                            </div>
                        </div>

                        <div style="background: linear-gradient(135deg, rgba(99, 102, 241, 0.08) 0%, rgba(139, 92, 246, 0.08) 100%); padding: 16px; border-radius: 10px; border: 1px solid rgba(99, 102, 241, 0.2);">
                            <div style="display: flex; align-items: start; gap: 12px;">
                                <span style="font-size: 24px;">💡</span>
                                <div>
                                    <div style="font-weight: 600; margin-bottom: 4px; color: var(--text-primary);">Astuce</div>
                                    <div style="font-size: 13px; color: var(--text-secondary); line-height: 1.5;">
                                        Les exports PDF et Excel nécessitent une connexion internet pour charger les bibliothèques. 
                                        Le format JSON fonctionne hors ligne.
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                    <div class="modal-footer" style="padding: 20px 24px; border-top: 1px solid var(--border-color); display: flex; justify-content: flex-end;">
                        <button class="btn btn-secondary" onclick="closeModal('exportModal')" style="padding: 10px 20px;">
                                                    Fermer
                        </button>
                        </button>
                    </div>
                </div>
            </div>
        `;

        document.body.insertAdjacentHTML('beforeend', modalHtml);
    }
}

// ============================================
// INSTANCE GLOBALE
// ============================================

const exportManager = new ExportManager();
window.exportManager = exportManager;

console.log('✅ ExportManager prêt');

