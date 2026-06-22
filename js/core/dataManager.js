/**
 * ============================================
 * 💾 DATA MANAGER - GESTION CENTRALISÉE
 * ============================================
 *
 * Ce fichier contient :
 * - 8 Classes MCD (Modèle Conceptuel de Données)
 * - Gestion LocalStorage
 * - Fonctions CRUD complètes
 * - Authentification
 * - Validation données
 *
 * MCD Multi-sociétés (administrateur) :
 * - Relation : ADMINISTRATEUR (1,1) — GÈRE — (1,n) SOCIÉTÉ
 *   → Une SOCIÉTÉ est gérée par un ADMINISTRATEUR.
 *   → Un ADMINISTRATEUR gère 1 à n SOCIÉTÉS (cabinet, groupe).
 * - Identifiant société courante sur ADMINISTRATEUR : societeCouranteCodeInterne.
 * - Liste des sociétés accessibles : administrateur.getSocietes() (délégués : droitsAccesSociete ; propriétaire / super-admin sans createdBy : societesVueRestreinte + societesAccesCodes).
 * - Accès société courante : getter administrateur.societe ou getSocieteCourante().
 * - Utilisateurs Ma Société : ADMINISTRATEUR avec createdBy non null ; ils héritent des sociétés du créateur.
 * - Sauvegarde groupée J+S+F : identifiant technique SaveManager.scheduleSaveView('dossierPermanent') (plus de vue dédiée).
 * - JURIDIQUE, SOCIAL, FISCAL : champs personnalisés possibles (toJSON inclut les propriétés dynamiques).
 * - Tables au niveau SOCIÉTÉ (désimbrication) : associesTable, etablissementsTable, participationsTable,
 *   vehiculesTable, associesEnAttenteTable, etablissementsEnAttenteTable, participationsEnAttenteTable,
 *   trajetsTable, documentsTable (clé = exerciceId). Juridique.toJSON ne persiste plus ces listes ; remplissage au chargement dans Societe.fromJSON.
 * Intérêt : plusieurs sociétés sans multiplier les comptes.
 *
 * MCD recommandé (docs/MCD.md §10) — référentiel commercial :
 * - REF_ETABLISSEMENT / REF_ROLE / REF_ETABLISSEMENT_ROLE / FICHE_CLIENT / gc_devis / gc_facture / gc_avoir
 *   (tables SQL ref_*, fiche_client, gc_*). La fiche client est liée 1:1 à un établissement référentiel,
 *   distinct des établissements du dossier juridique (ETABLISSEMENT §2.6).
 * - La classe Client ci-dessous reste le modèle historique (liste Societe.clients) jusqu’à bascule métier.
 */

// ============================================
// CLASSE ASSOCIÉ (ENRICHIE)
// ============================================

class Associe {
    constructor(titre, nom, prenom, email, telephone, nombreParts, montantParts, adresse, codePostal, ville, dateEntree, dateSortie, etatCivil, dateNaissance, lieuNaissance, nationalite, typePieceIdentite, numeroPieceIdentite, expirationPieceIdentite, regimeMatrimonial, conjointNom, conjointPrenom, pourcentageCapital, pourcentageDroitsVote, valeurTotaleParts, codeInterne = null) {
        // Informations personnelles
        this.titre = titre || ''; // M. ou Mme
        this.nom = nom || '';
        this.prenom = prenom || '';
        this.email = email || '';
        this.telephone = telephone || '';
        this.dateNaissance = dateNaissance || '';
        this.lieuNaissance = lieuNaissance || '';
        this.nationalite = nationalite || '';
        this.typePieceIdentite = typePieceIdentite || '';
        this.numeroPieceIdentite = numeroPieceIdentite || '';
        this.expirationPieceIdentite = expirationPieceIdentite || '';
        this.regimeMatrimonial = regimeMatrimonial || '';
        this.conjointNom = conjointNom || '';
        this.conjointPrenom = conjointPrenom || '';
        
        // Adresse complète
        this.adresse = adresse || '';
        this.codePostal = codePostal || '';
        this.ville = ville || '';
        
        // Dates et statut
        this.dateEntree = dateEntree || ''; // Date d'entrée dans la société
        this.dateSortie = dateSortie || ''; // Date de sortie (si applicable)
        this.etatCivil = etatCivil || ''; // Célibataire, Marié(e), etc.

        // Parts
        this.nombreParts = parseInt(nombreParts) || 0;
        this.montantParts = parseFloat(montantParts) || 0;
        this.pourcentageCapital = parseFloat(pourcentageCapital) || 0;
        this.pourcentageDroitsVote = parseFloat(pourcentageDroitsVote) || 0;
        this.valeurTotaleParts = parseFloat(valeurTotaleParts) || 0;

        // Note : les données véhicule sont portées par l'entité VEHICULE (proprietaireAssocieCodeInterne),
        // pas par ASSOCIE. Ces champs ont été supprimés du MCD §2.8.

        // Type d'associé et personne morale (facultatifs)
        this.typeAssocie = 'physique'; // 'physique' ou 'morale'
        this.societeDenomination = '';
        this.societeForme = '';
        this.societeSIREN = '';
        this.societeSIRET = '';
        this.societeAdresse = '';
        this.societeCodePostal = '';
        this.societeVille = '';
        this.representantNom = '';
        this.representantPrenom = '';
        this.representantFonction = '';
        
        // Liens sociétés : liste de { siret, denomination } ; si non vide, l'associé est verrouillé
        this.associeLiens = [];
        // Déprécié : gardé pour compatibilité ; associeLie = true si associeLiens.length > 0
        this.associeLie = false;

        // Code interne unique (même logique que Code interne de la société)
        this.codeInterne = codeInterne || this.genererCodeInterne();
        // Souhaitez-vous renseigner pièce d'identité, régime matrimonial, conjoint ? (true = pris en compte dans le taux de complétude)
        this.renseignerIdConjoint = true;
        // Documents / pièces jointes (contrats, justificatifs)
        this.documents = [];
    }

    genererCodeInterne() {
        const caracteres = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
        let code = '';
        for (let i = 0; i < 50; i++) {
            code += caracteres.charAt(Math.floor(Math.random() * caracteres.length));
        }
        return code;
    }

    getNomComplet() {
        const titre = this.titre ? this.titre + ' ' : '';
        return `${titre}${this.prenom} ${this.nom}`.trim();
    }

    getAdresseComplete() {
        if (!this.adresse) return 'N/A';
        return `${this.adresse}, ${this.codePostal} ${this.ville}`.trim();
    }

    isActif() {
        // Actif si pas de date de sortie ou date future
        if (!this.dateSortie) return true;
        const sortie = new Date(this.dateSortie);
        const aujourdhui = new Date();
        return sortie > aujourdhui;
    }

    calculerPourcentage(totalParts) {
        if (totalParts === 0) return 0;
        return ((this.nombreParts / totalParts) * 100).toFixed(2);
    }

    isEmailValid() {
        if (!this.email) return true; // Email optionnel
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        return emailRegex.test(this.email);
    }

    toJSON() {
        return {
            titre: this.titre,
            nom: this.nom,
            prenom: this.prenom,
            email: this.email,
            telephone: this.telephone,
            dateNaissance: this.dateNaissance,
            lieuNaissance: this.lieuNaissance,
            nationalite: this.nationalite,
            typePieceIdentite: this.typePieceIdentite,
            numeroPieceIdentite: this.numeroPieceIdentite,
            expirationPieceIdentite: this.expirationPieceIdentite,
            regimeMatrimonial: this.regimeMatrimonial,
            conjointNom: this.conjointNom,
            conjointPrenom: this.conjointPrenom,
            adresse: this.adresse,
            codePostal: this.codePostal,
            ville: this.ville,
            dateEntree: this.dateEntree,
            dateSortie: this.dateSortie,
            etatCivil: this.etatCivil,
            nombreParts: this.nombreParts,
            montantParts: this.montantParts,
            pourcentageCapital: this.pourcentageCapital,
            pourcentageDroitsVote: this.pourcentageDroitsVote,
            valeurTotaleParts: this.valeurTotaleParts,
            // Type / Personne morale
            typeAssocie: this.typeAssocie,
            societeDenomination: this.societeDenomination,
            societeForme: this.societeForme,
            societeSIREN: this.societeSIREN,
            societeSIRET: this.societeSIRET,
            societeAdresse: this.societeAdresse,
            societeCodePostal: this.societeCodePostal,
            societeVille: this.societeVille,
            representantNom: this.representantNom,
            representantPrenom: this.representantPrenom,
            representantFonction: this.representantFonction,
            associeLie: this.associeLie,
            associeLiens: Array.isArray(this.associeLiens) ? this.associeLiens : [],
            codeInterne: this.codeInterne,
            renseignerIdConjoint: this.renseignerIdConjoint,
            documents: (this.documents || []).map(d => d && typeof d.toJSON === 'function' ? d.toJSON() : null).filter(Boolean)
        };
    }

    static fromJSON(json) {
        const a = new Associe(
            json.titre,
            json.nom,
            json.prenom,
            json.email,
            json.telephone,
            json.nombreParts,
            json.montantParts,
            json.adresse,
            json.codePostal,
            json.ville,
            json.dateEntree,
            json.dateSortie,
            json.etatCivil,
            json.dateNaissance,
            json.lieuNaissance,
            json.nationalite,
            json.typePieceIdentite,
            json.numeroPieceIdentite,
            json.expirationPieceIdentite,
            json.regimeMatrimonial,
            json.conjointNom,
            json.conjointPrenom,
            json.pourcentageCapital,
            json.pourcentageDroitsVote,
            json.valeurTotaleParts,
            json.codeInterne
        );
        if (json.hasOwnProperty('renseignerIdConjoint')) a.renseignerIdConjoint = json.renseignerIdConjoint === true;
        // Injecter champs type/morale si présents
        if (json.typeAssocie) a.typeAssocie = json.typeAssocie;
        if (json.societeDenomination) a.societeDenomination = json.societeDenomination;
        if (json.societeForme) a.societeForme = json.societeForme;
        if (json.societeSIREN) a.societeSIREN = json.societeSIREN;
        if (json.societeSIRET) a.societeSIRET = json.societeSIRET;
        if (json.societeAdresse) a.societeAdresse = json.societeAdresse;
        if (json.societeCodePostal) a.societeCodePostal = json.societeCodePostal;
        if (json.societeVille) a.societeVille = json.societeVille;
        if (json.representantNom) a.representantNom = json.representantNom;
        if (json.representantPrenom) a.representantPrenom = json.representantPrenom;
        if (json.representantFonction) a.representantFonction = json.representantFonction;
        if (json.associeLie !== undefined) a.associeLie = json.associeLie === true || json.associeLie === 'true';
        if (Array.isArray(json.associeLiens)) a.associeLiens = json.associeLiens.slice();
        else if (a.associeLie && (json.societeSIRET || json.societeDenomination)) a.associeLiens = [{ siret: json.societeSIRET || '', denomination: json.societeDenomination || '' }];
        a.documents = Array.isArray(json.documents) ? json.documents.map(d => Document.fromJSON(d)).filter(Boolean) : [];
        return a;
    }
}

// ============================================
// CLASSE VÉHICULE (entité à part entière)
// ============================================
// MCD : VÉHICULE (0,n) ↔ ASSOCIÉ (0,1) ; DIRIGEANT ↔ VÉHICULE (véhicule utilisateur).
// Un associé ou le dirigeant peut avoir un ou plusieurs véhicules. proprietaireAssocieCodeInterne = null => véhicule du dirigeant.

class Vehicule {
    constructor(immatriculation, marque, modele, codeInterne = null) {
        this.codeInterne = codeInterne || this.genererCodeInterne();
        this.immatriculation = immatriculation || '';
        this.marque = marque || '';
        this.modele = modele || '';
        this.typeVehicule = ''; // Voiture, Moto, Autre
        this.energieVehicule = ''; // Essence, Diesel, Hybride, Électrique
        this.dateAchatVehicule = '';
        this.kilometrageVehicule = 0;
        this.proprietaireVehicule = ''; // Personnel, Société, Location
        this.usageProPourcent = 0; // 0..100
        this.puissanceFiscaleCV = 0;
        this.dateDebutRemboursementFraisKm = ''; // pour dirigeant
        /** null = véhicule du dirigeant ; sinon codeInterne de l'associé propriétaire */
        this.proprietaireAssocieCodeInterne = null;
        /** true si le véhicule appartient au dirigeant (XOR avec proprietaireAssocieCodeInterne).
         *  Toujours dérivé de proprietaireAssocieCodeInterne ; stocké explicitement pour la persistance SQL. */
        this.estProprietaireDirigeant = (this.proprietaireAssocieCodeInterne === null);
    }

    genererCodeInterne() {
        const caracteres = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
        let code = '';
        for (let i = 0; i < 50; i++) {
            code += caracteres.charAt(Math.floor(Math.random() * caracteres.length));
        }
        return code;
    }

    getLibelleCourt() {
        const m = (this.marque || '').trim();
        const mod = (this.modele || '').trim();
        const immat = (this.immatriculation || '').trim();
        if (m || mod) return (m + ' ' + mod).trim() + (immat ? ' — ' + immat : '');
        return immat || ('Véhicule ' + (this.codeInterne || '').slice(0, 8));
    }

    toJSON() {
        return {
            codeInterne: this.codeInterne,
            immatriculation: this.immatriculation,
            marque: this.marque,
            modele: this.modele,
            typeVehicule: this.typeVehicule,
            energieVehicule: this.energieVehicule,
            dateAchatVehicule: this.dateAchatVehicule,
            kilometrageVehicule: parseInt(this.kilometrageVehicule) || 0,
            proprietaireVehicule: this.proprietaireVehicule,
            usageProPourcent: parseInt(this.usageProPourcent) || 0,
            puissanceFiscaleCV: parseInt(this.puissanceFiscaleCV) || 0,
            dateDebutRemboursementFraisKm: this.dateDebutRemboursementFraisKm || '',
            proprietaireAssocieCodeInterne: this.proprietaireAssocieCodeInterne != null ? this.proprietaireAssocieCodeInterne : null,
            estProprietaireDirigeant: this.proprietaireAssocieCodeInterne === null
        };
    }

    static fromJSON(json) {
        if (!json) return null;
        const v = new Vehicule(json.immatriculation || '', json.marque || '', json.modele || '', json.codeInterne || null);
        v.typeVehicule = json.typeVehicule || '';
        v.energieVehicule = json.energieVehicule || '';
        v.dateAchatVehicule = json.dateAchatVehicule || '';
        v.kilometrageVehicule = parseInt(json.kilometrageVehicule) || 0;
        v.proprietaireVehicule = json.proprietaireVehicule || '';
        v.usageProPourcent = parseInt(json.usageProPourcent) || 0;
        v.puissanceFiscaleCV = parseInt(json.puissanceFiscaleCV) || 0;
        v.dateDebutRemboursementFraisKm = json.dateDebutRemboursementFraisKm || '';
        v.proprietaireAssocieCodeInterne = json.proprietaireAssocieCodeInterne != null && json.proprietaireAssocieCodeInterne !== '' ? json.proprietaireAssocieCodeInterne : null;
        v.estProprietaireDirigeant = (v.proprietaireAssocieCodeInterne === null);
        return v;
    }
}

// ============================================
// CLASSE DOCUMENT (pièces jointes)
// ============================================
// MCD : DOCUMENT (1,n) lié à SOCIÉTÉ/EXERCICE, ASSOCIÉ, CLIENT. Centralise Kbis, statuts, contrats, justificatifs.

class Document {
    constructor(nom, type, date, codeInterne = null) {
        this.codeInterne = codeInterne || this.genererCodeInterne();
        this.nom = nom || '';
        this.type = type || ''; // Kbis, Statuts, Contrat, Justificatif, Autre
        this.date = date || ''; // ISO ou date affichable
        this.fileName = ''; // nom du fichier original
        this.fileSize = 0; // octets (optionnel)
        this.url = ''; // lien externe ou référence
    }

    genererCodeInterne() {
        const caracteres = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
        let code = '';
        for (let i = 0; i < 50; i++) {
            code += caracteres.charAt(Math.floor(Math.random() * caracteres.length));
        }
        return code;
    }

    getLibelle() {
        const n = (this.nom || '').trim();
        const t = (this.type || '').trim();
        if (n) return t ? (t + ' — ' + n) : n;
        return t || ('Document ' + (this.codeInterne || '').slice(0, 8));
    }

    toJSON() {
        return {
            codeInterne: this.codeInterne,
            nom: this.nom,
            type: this.type,
            date: this.date,
            fileName: this.fileName || '',
            fileSize: parseInt(this.fileSize) || 0,
            url: this.url || ''
        };
    }

    static fromJSON(json) {
        if (!json) return null;
        const d = new Document(json.nom || '', json.type || '', json.date || '', json.codeInterne || null);
        d.fileName = json.fileName || '';
        d.fileSize = parseInt(json.fileSize) || 0;
        d.url = json.url || '';
        return d;
    }
}

Document.TYPES = ['Kbis', 'Statuts', 'Contrat', 'Justificatif', 'Autre'];

// ============================================
// CLASSE JURIDIQUE
// ============================================

class Juridique {
    constructor() {
        // Informations de base
        this.raisonSociale = '';
        this.formeJuridique = '';
        this.capitalSocial = 0;
        this.siret = '';
        this.adresse = '';
        this.codePostal = '';
        this.ville = '';

        // Informations avancées
        this.dateCreation = '';
        this.numeroRCS = '';
        this.objetSocial = '';
        this.dureeSociete = 99; // Par défaut 99 ans
        this.dateCloture = '';
        this.dateFinSociete = ''; // Calculée automatiquement

        // Gestion des salariés
        this.gestionSalaries = ''; // 'Oui' ou 'Non'

        // Associés (REMARQUE: Les associés sont maintenant dans l'exercice, pas ici)
        this.nombreAssocies = 0;
        this.associes = [];
        this.enableAssocies = false; // État de la checkbox pour activer la gestion des associés (même logique qu'établissements)

        // Établissements (propriété juridique.etablissementsSecondaires)
        this.etablissementsSecondaires = []; // [{denomination, siret, adresse, codePostal, ville}]
        this.enableEtablissements = false; // État de la checkbox pour activer les établissements
        this.nombreEtablissements = 0; // Nombre de fiches d'établissements à créer
        // Participations / Filiales
        this.participations = []; // [{societe, forme, siren, siret, pourcentageCapital, pourcentageVote, role}]
        this.enableParticipations = false; // État de la checkbox pour activer les participations
        this.nombreParticipations = 0; // Nombre de fiches de participations à créer
        // Véhicules (entité à part : ASSOCIÉ (0,n) ↔ VÉHICULE (0,1), DIRIGEANT ↔ VÉHICULE)
        this.vehicules = [];
        /** FK vers vehicule.vehicule_id — véhicule principal sélectionné pour le dirigeant (nullable). */
        this.vehiculeUtilisateurId = null;
        // Documents / pièces jointes (société ou exercice : Kbis, statuts, justificatifs)
        this.documents = [];
        /** Import Excel utilisateurs Ma Société — file d'attente avant création de compte (même logique que les autres imports en attente). */
        this.utilisateurs = [];
        this.utilisateursEnAttente = [];
        this.nombreUtilisateurs = 0;
        this.nombreUtilisateursEnAttente = 0;
    }

    /**
     * Calculer la date de fin de la société
     * Date de création + durée en années
     */
    calculerDateFinSociete() {
        if (!this.dateCreation || !this.dureeSociete) {
            this.dateFinSociete = '';
            return;
        }

        const dateDebut = new Date(this.dateCreation);
        const dateFin = new Date(dateDebut);
        dateFin.setFullYear(dateFin.getFullYear() + parseInt(this.dureeSociete));

        this.dateFinSociete = dateFin.toISOString().split('T')[0];
        return this.dateFinSociete;
    }

    /**
     * Mettre à jour la durée et recalculer la date de fin
     */
    setDureeSociete(duree) {
        this.dureeSociete = parseInt(duree) || 99;
        this.calculerDateFinSociete();
    }

    /**
     * Mettre à jour la date de création et recalculer la date de fin
     */
    setDateCreation(date) {
        this.dateCreation = date;
        this.calculerDateFinSociete();
    }

    getTotalParts() {
        return this.associes.reduce((sum, a) => sum + parseInt(a.nombreParts || 0), 0);
    }

    getTotalCapital() {
        return this.associes.reduce((sum, a) => sum + parseFloat(a.montantParts || 0), 0);
    }

    verifierRepartition() {
        const totalPourcentage = this.associes.reduce((sum, a) => {
            return sum + parseFloat(a.calculerPourcentage(this.getTotalParts()));
        }, 0);
        return Math.abs(totalPourcentage - 100) < 0.01; // Tolérance pour erreurs d'arrondi
    }

    addAssocie(associe) {
        this.associes.push(associe);
        this.nombreAssocies = this.associes.length;
    }

    removeAssocie(index) {
        this.associes.splice(index, 1);
        this.nombreAssocies = this.associes.length;
    }

    toJSON() {
        const out = {
            raisonSociale: this.raisonSociale,
            formeJuridique: this.formeJuridique,
            capitalSocial: this.capitalSocial,
            siret: this.siret,
            adresse: this.adresse,
            codePostal: this.codePostal,
            ville: this.ville,
            dateCreation: this.dateCreation,
            numeroRCS: this.numeroRCS,
            objetSocial: this.objetSocial,
            dureeSociete: this.dureeSociete,
            dateCloture: this.dateCloture,
            dateFinSociete: this.dateFinSociete,
            gestionSalaries: this.gestionSalaries,
            vehicules: [],
            documents: [],
            trajets: Array.isArray(this.trajets) ? this.trajets.slice() : [],
            trajetsParDate:
                this.trajetsParDate && typeof this.trajetsParDate === 'object'
                    ? Object.assign({}, this.trajetsParDate)
                    : {},
            fraisKmMoisVerrouilles: Array.isArray(this.fraisKmMoisVerrouilles) ? this.fraisKmMoisVerrouilles : [],
            fraisKmMoisValides: Array.isArray(this.fraisKmMoisValides) ? this.fraisKmMoisValides.slice() : [],
            fraisKmDocumentsMois:
                this.fraisKmDocumentsMois && typeof this.fraisKmDocumentsMois === 'object'
                    ? Object.assign({}, this.fraisKmDocumentsMois)
                    : {},
            fraisKmDeclotureRequests: Array.isArray(this.fraisKmDeclotureRequests)
                ? this.fraisKmDeclotureRequests.slice()
                : [],
            nombreAssocies: this.nombreAssocies,
            /* associes : source de vérité = table ASSOCIE au niveau Société (associesTable) ; on n’écrit plus ici pour éviter l’imbrication */
            associes: [],
            enableAssocies: this.enableAssocies,
            associesEnAttente: [],
            nombreAssociesEnAttente: this.nombreAssociesEnAttente !== undefined ? this.nombreAssociesEnAttente : 0,
            etablissementsSecondaires: [],
            etablissementsEnAttente: [],
            nombreEtablissementsEnAttente: this.nombreEtablissementsEnAttente !== undefined ? this.nombreEtablissementsEnAttente : 0,
            enableEtablissements: this.enableEtablissements,
            nombreEtablissements: this.nombreEtablissements,
            participations: [],
            participationsEnAttente: [],
            nombreParticipationsEnAttente: this.nombreParticipationsEnAttente !== undefined ? this.nombreParticipationsEnAttente : 0,
            enableParticipations: this.enableParticipations,
            nombreParticipations: this.nombreParticipations,
            utilisateurs: this.utilisateurs || [],
            nombreUtilisateurs: this.nombreUtilisateurs !== undefined ? this.nombreUtilisateurs : 0
        };
        // Champs personnalisés (Gestion des champs) : inclure toute propriété supplémentaire pour persistance et rechargement
        Object.keys(this).forEach(function(k) {
            if (Object.prototype.hasOwnProperty.call(out, k)) return;
            var v = this[k];
            if (v === undefined || typeof v === 'function') return;
            if (typeof v === 'object' && v !== null && typeof v.toJSON === 'function') return;
            out[k] = v;
        }, this);
        return out;
    }

    static fromJSON(json) {
        const juridique = new Juridique();
        Object.assign(juridique, json);
        juridique.associes = (json.associes || []).map(a => Associe.fromJSON(a));
        juridique.associesEnAttente = json.associesEnAttente || [];
        juridique.nombreAssociesEnAttente = json.nombreAssociesEnAttente !== undefined ? json.nombreAssociesEnAttente : 0;
        juridique.enableAssocies = json.enableAssocies !== undefined ? json.enableAssocies : ((json.associes && json.associes.length > 0) || ((json.nombreAssocies || 0) > 0));
        juridique.dureeSociete = json.dureeSociete || 99;
        juridique.dateFinSociete = json.dateFinSociete || '';
        juridique.gestionSalaries = json.gestionSalaries !== undefined ? json.gestionSalaries : '';
        juridique.trajets = Array.isArray(json.trajets) ? json.trajets : [];
        juridique.trajetsParDate = json.trajetsParDate && typeof json.trajetsParDate === 'object' ? json.trajetsParDate : {};
        juridique.fraisKmMoisVerrouilles = Array.isArray(json.fraisKmMoisVerrouilles) ? json.fraisKmMoisVerrouilles : [];
        juridique.etablissementsSecondaires = json.etablissementsSecondaires || [];
        juridique.etablissementsEnAttente = json.etablissementsEnAttente || [];
        juridique.nombreEtablissementsEnAttente = json.nombreEtablissementsEnAttente !== undefined ? json.nombreEtablissementsEnAttente : 0;
        juridique.enableEtablissements = json.enableEtablissements !== undefined ? json.enableEtablissements : false;
        juridique.nombreEtablissements = json.nombreEtablissements !== undefined ? json.nombreEtablissements : 0;
        juridique.participations = json.participations || [];
        juridique.participationsEnAttente = json.participationsEnAttente || [];
        juridique.nombreParticipationsEnAttente = json.nombreParticipationsEnAttente !== undefined ? json.nombreParticipationsEnAttente : 0;
        juridique.enableParticipations = json.enableParticipations !== undefined ? json.enableParticipations : false;
        juridique.nombreParticipations = json.nombreParticipations !== undefined ? json.nombreParticipations : 0;
        juridique.utilisateurs = json.utilisateurs || [];
        juridique.utilisateursEnAttente = Array.isArray(json.utilisateursEnAttente) ? json.utilisateursEnAttente.slice() : [];
        juridique.nombreUtilisateursEnAttente = json.nombreUtilisateursEnAttente !== undefined ? json.nombreUtilisateursEnAttente : (juridique.utilisateursEnAttente || []).length;
        juridique.nombreUtilisateurs = json.nombreUtilisateurs !== undefined ? json.nombreUtilisateurs : 0;
        // Migration : ancien stockage unique dans `utilisateurs` → file `utilisateursEnAttente`
        if ((!juridique.utilisateursEnAttente || juridique.utilisateursEnAttente.length === 0) && Array.isArray(juridique.utilisateurs) && juridique.utilisateurs.length > 0) {
            juridique.utilisateursEnAttente = juridique.utilisateurs.map(function (u) { return u && typeof u === 'object' ? Object.assign({}, u) : u; }).filter(Boolean);
            juridique.utilisateurs = [];
            juridique.nombreUtilisateursEnAttente = juridique.utilisateursEnAttente.length;
            juridique.nombreUtilisateurs = juridique.nombreUtilisateursEnAttente;
        }
        // Véhicules : entité à part ; migration depuis vehiculeUtilisateur + associes
        juridique.documents = Array.isArray(json.documents) ? json.documents.map(d => Document.fromJSON(d)).filter(Boolean) : [];
        if (Array.isArray(json.vehicules) && json.vehicules.length > 0) {
            juridique.vehicules = json.vehicules.map(v => Vehicule.fromJSON(v)).filter(Boolean);
        } else {
            juridique.vehicules = [];
            const vu = json.vehiculeUtilisateur && typeof json.vehiculeUtilisateur === 'object' ? json.vehiculeUtilisateur : null;
            if (vu && (vu.marque || vu.modele || vu.immatriculation || vu.immatriculationVehicule)) {
                const vDir = new Vehicule(vu.immatriculation || vu.immatriculationVehicule || '', vu.marque || vu.marqueVehicule || '', vu.modele || vu.modeleVehicule || '');
                vDir.typeVehicule = vu.typeVehicule || '';
                vDir.energieVehicule = vu.energieVehicule || '';
                vDir.dateAchatVehicule = vu.dateAchatVehicule || '';
                vDir.kilometrageVehicule = parseInt(vu.kilometrageVehicule) || 0;
                vDir.proprietaireVehicule = vu.proprietaireVehicule || '';
                vDir.usageProPourcent = parseInt(vu.usageProPourcent) || 0;
                vDir.puissanceFiscaleCV = parseInt(vu.puissanceFiscaleCV) || 0;
                vDir.dateDebutRemboursementFraisKm = vu.dateDebutRemboursementFraisKm || '';
                vDir.proprietaireAssocieCodeInterne = null;
                juridique.vehicules.push(vDir);
            }
            (json.associes || []).forEach((a, i) => {
                const associe = juridique.associes[i];
                if (!associe) return;
                if (a.utiliseVehicule !== 'Oui') return;
                if (!a.marqueVehicule && !a.modeleVehicule && !a.immatriculationVehicule) return;
                const vAss = new Vehicule(a.immatriculationVehicule || '', a.marqueVehicule || '', a.modeleVehicule || '', null);
                vAss.typeVehicule = a.typeVehicule || '';
                vAss.energieVehicule = a.energieVehicule || '';
                vAss.dateAchatVehicule = a.dateAchatVehicule || '';
                vAss.kilometrageVehicule = parseInt(a.kilometrageVehicule) || 0;
                vAss.proprietaireVehicule = a.proprietaireVehicule || '';
                vAss.usageProPourcent = parseInt(a.usageProPourcent) || 0;
                vAss.puissanceFiscaleCV = parseInt(a.puissanceFiscaleCV) || 0;
                vAss.proprietaireAssocieCodeInterne = associe.codeInterne || null;
                juridique.vehicules.push(vAss);
            });
        }
        return juridique;
    }

    /** Retourne les véhicules du dirigeant (proprietaireAssocieCodeInterne === null). */
    getVehiculesDirigeant() {
        return (this.vehicules || []).filter(v => v && v.proprietaireAssocieCodeInterne == null);
    }

    /** Retourne les véhicules d'un associé (par codeInterne). */
    getVehiculesAssocie(associeCodeInterne) {
        if (!associeCodeInterne) return [];
        return (this.vehicules || []).filter(v => v && v.proprietaireAssocieCodeInterne === associeCodeInterne);
    }

    /** Retourne les documents filtrés par type (Kbis, Statuts, Contrat, Justificatif, Autre). */
    getDocumentsByType(type) {
        if (!type) return this.documents || [];
        return (this.documents || []).filter(d => d && d.type === type);
    }

    /** Liste plate pour affichage : chaque item a le véhicule + isDirigeant + prenom/nom du propriétaire. */
    getVehiculesListeAvecProprietaire() {
        const out = [];
        const vehicules = this.vehicules || [];
        vehicules.forEach(v => {
            if (!v) return;
            const isDirigeant = v.proprietaireAssocieCodeInterne == null;
            let prenom = '', nom = '';
            if (!isDirigeant) {
                const associe = (this.associes || []).find(a => a && a.codeInterne === v.proprietaireAssocieCodeInterne);
                if (associe) {
                    prenom = associe.prenom || '';
                    nom = associe.nom || '';
                }
            }
            out.push({ vehicule: v, isDirigeant, prenom, nom, codeInterne: v.codeInterne });
        });
        return out;
    }
}

// ============================================
// CLASSE SOCIAL
// ============================================

class Social {
    constructor() {
        // === IDENTIFIANTS ET AFFILIATIONS ===
        this.numeroURSSAF = '';
        this.numeroSIRET = ''; // SIRET de l'établissement
        this.codeNAF = ''; // Code APE/NAF
        this.libelleNAF = ''; // Libellé de l'activité
        
        // === CONVENTION COLLECTIVE ===
        this.conventionCollective = '';
        this.codeIDCC = '';
        this.dateApplicationConvention = '';
        
        // === EFFECTIFS ===
        this.nombreSalaries = 0;
        this.nombreCDI = 0;
        this.nombreCDD = 0;
        this.nombreTempsPlein = 0;
        this.nombreTempsPartiel = 0;
        this.nombreApprentis = 0;
        this.nombreStagiaires = 0;
        this.effectifMoyen = 0; // Effectif moyen annuel
        
        // === MASSE SALARIALE ===
        this.masseSalarialeAnnuelle = 0;
        this.salaireMoyenBrut = 0;
        this.chargesSociales = 0;
        this.tauxCharges = 0; // En pourcentage
        
        // === CAISSES ET ORGANISMES ===
        this.caisseRetraite = '';
        this.numeroCaisseRetraite = '';
        this.caissePrevoyance = '';
        this.numeroPrevoyance = '';
        this.mutuelleSante = '';
        this.numeroMutuelle = '';
        this.medecineduTravail = '';
        this.numeroMedecineTravail = '';
        
        // === REPRÉSENTATION DU PERSONNEL ===
        this.comiteEntreprise = ''; // Oui/Non
        this.deleguesSyndicaux = ''; // Oui/Non
        this.comiteSocieteEconomique = ''; // CSE - Oui/Non
        this.nombreRepresentants = 0;
        
        // === FORMATIONS ===
        this.budgetFormation = 0;
        this.nombreHeuresFormation = 0;
        this.OPCO = ''; // Opérateur de compétences
        this.numeroOPCO = '';
        
        // === RISQUES ET SÉCURITÉ ===
        this.documentUniqueEvaluation = ''; // DUER - Oui/Non
        this.dateDerniereDUER = '';
        this.tauxAccidentTravail = 0;
        this.nombreAccidentsTravail = 0;
        this.numeroRisqueProfessionnel = '';
        
        // === CONTRATS ET AIDES ===
        this.contratsAides = ''; // Contrats aidés - Oui/Non
        this.typeContratsAides = ''; // Apprentissage, Professionnalisation, etc.
        this.aidesEmploi = ''; // Détail des aides
        this.creditImpotApprentissage = 0;
        
        // === TEMPS DE TRAVAIL ===
        this.dureeTravailHebdo = 35; // Durée hebdomadaire (par défaut 35h)
        this.heuresSupplementaires = 0;
        this.joursFeries = 0;
        this.joursCongesPayes = 25; // Nombre de jours CP (par défaut 25)
        this.joursRTT = 0;
        
        // === INSPECTION DU TRAVAIL ===
        this.inspectionTravail = '';
        this.adresseInspection = '';
        this.dateDernierControle = '';
        this.observationsControle = '';
        
        // === COTISATIONS ===
        this.totalCotisationsPatronales = 0;
        this.totalCotisationsSalariales = 0;
        this.dateDeclarationDSN = ''; // Date de déclaration sociale nominative
        this.periodiciteDeclaration = ''; // Mensuelle/Trimestrielle
        
        // === COMMENTAIRES ===
        this.commentairesSocial = '';
        this.observationsSocial = '';
        this.particularites = '';
    }

    toJSON() {
        const out = {
            // Identifiants
            numeroURSSAF: this.numeroURSSAF,
            numeroSIRET: this.numeroSIRET,
            codeNAF: this.codeNAF,
            libelleNAF: this.libelleNAF,
            
            // Convention
            conventionCollective: this.conventionCollective,
            codeIDCC: this.codeIDCC,
            dateApplicationConvention: this.dateApplicationConvention,
            
            // Effectifs
            nombreSalaries: this.nombreSalaries,
            nombreCDI: this.nombreCDI,
            nombreCDD: this.nombreCDD,
            nombreTempsPlein: this.nombreTempsPlein,
            nombreTempsPartiel: this.nombreTempsPartiel,
            nombreApprentis: this.nombreApprentis,
            nombreStagiaires: this.nombreStagiaires,
            effectifMoyen: this.effectifMoyen,
            
            // Masse salariale
            masseSalarialeAnnuelle: this.masseSalarialeAnnuelle,
            salaireMoyenBrut: this.salaireMoyenBrut,
            chargesSociales: this.chargesSociales,
            tauxCharges: this.tauxCharges,
            
            // Caisses
            caisseRetraite: this.caisseRetraite,
            numeroCaisseRetraite: this.numeroCaisseRetraite,
            caissePrevoyance: this.caissePrevoyance,
            numeroPrevoyance: this.numeroPrevoyance,
            mutuelleSante: this.mutuelleSante,
            numeroMutuelle: this.numeroMutuelle,
            medecineduTravail: this.medecineduTravail,
            numeroMedecineTravail: this.numeroMedecineTravail,
            
            // Représentation
            comiteEntreprise: this.comiteEntreprise,
            deleguesSyndicaux: this.deleguesSyndicaux,
            comiteSocieteEconomique: this.comiteSocieteEconomique,
            nombreRepresentants: this.nombreRepresentants,
            
            // Formations
            budgetFormation: this.budgetFormation,
            nombreHeuresFormation: this.nombreHeuresFormation,
            OPCO: this.OPCO,
            numeroOPCO: this.numeroOPCO,
            
            // Risques
            documentUniqueEvaluation: this.documentUniqueEvaluation,
            dateDerniereDUER: this.dateDerniereDUER,
            tauxAccidentTravail: this.tauxAccidentTravail,
            nombreAccidentsTravail: this.nombreAccidentsTravail,
            numeroRisqueProfessionnel: this.numeroRisqueProfessionnel,
            
            // Contrats aidés
            contratsAides: this.contratsAides,
            typeContratsAides: this.typeContratsAides,
            aidesEmploi: this.aidesEmploi,
            creditImpotApprentissage: this.creditImpotApprentissage,
            
            // Temps de travail
            dureeTravailHebdo: this.dureeTravailHebdo,
            heuresSupplementaires: this.heuresSupplementaires,
            joursFeries: this.joursFeries,
            joursCongesPayes: this.joursCongesPayes,
            joursRTT: this.joursRTT,
            
            // Inspection
            inspectionTravail: this.inspectionTravail,
            adresseInspection: this.adresseInspection,
            dateDernierControle: this.dateDernierControle,
            observationsControle: this.observationsControle,
            
            // Cotisations
            totalCotisationsPatronales: this.totalCotisationsPatronales,
            totalCotisationsSalariales: this.totalCotisationsSalariales,
            dateDeclarationDSN: this.dateDeclarationDSN,
            periodiciteDeclaration: this.periodiciteDeclaration,
            
            // Commentaires
            commentairesSocial: this.commentairesSocial,
            observationsSocial: this.observationsSocial,
            particularites: this.particularites
        };
        // Champs personnalisés (Gestion des champs)
        Object.keys(this).forEach(function(k) {
            if (Object.prototype.hasOwnProperty.call(out, k)) return;
            var v = this[k];
            if (v === undefined || typeof v === 'function') return;
            if (typeof v === 'object' && v !== null && typeof v.toJSON === 'function') return;
            out[k] = v;
        }, this);
        return out;
    }

    static fromJSON(json) {
        const social = new Social();
        Object.assign(social, json);
        return social;
    }
}


// ============================================
// CLASSE FISCAL
// ============================================

class Fiscal {
    constructor() {
        this.numeroTVA = '';
        this.regimeFiscal = '';
        this.typeImpot = '';
        this.categorieRevenu = '';
        this.regimeTVA = '';
        this.jourDepotTVA = '';
        this.centreImpots = '';
        this.commentaireFiscal = '';
        this.observationsFiscal = '';
    }

    toJSON() {
        const out = {
            numeroTVA: this.numeroTVA,
            regimeFiscal: this.regimeFiscal,
            typeImpot: this.typeImpot,
            categorieRevenu: this.categorieRevenu,
            regimeTVA: this.regimeTVA,
            jourDepotTVA: this.jourDepotTVA,
            centreImpots: this.centreImpots,
            commentaireFiscal: this.commentaireFiscal,
            observationsFiscal: this.observationsFiscal
        };
        // Champs personnalisés (Gestion des champs)
        Object.keys(this).forEach(function(k) {
            if (Object.prototype.hasOwnProperty.call(out, k)) return;
            var v = this[k];
            if (v === undefined || typeof v === 'function') return;
            if (typeof v === 'object' && v !== null && typeof v.toJSON === 'function') return;
            out[k] = v;
        }, this);
        return out;
    }

    static fromJSON(json) {
        const fiscal = new Fiscal();
        Object.assign(fiscal, json);
        return fiscal;
    }
}

// ============================================
// CLASSE EXERCICE
// ============================================

class Exercice {
    constructor(dateDebut, dateFin) {
        this.id = this.genererIdUnique();
        this.dateDebut = dateDebut;
        this.dateFin = dateFin;
        this.codeExercice = this.genererCodeExercice(dateFin); // Utilise date de CLÔTURE
        /** Statut de dossier : 'en_cours' | 'cloture'. Rétrocompat : 'ouvert' = en_cours */
        this.statut = 'en_cours';
        this.dateCreation = new Date().toISOString();

        // Données de la société pour cet exercice
        this.juridique = new Juridique();
        this.social = new Social();
        this.fiscal = new Fiscal();
        /** Statut de saisie par champ (obligatoire / recommandé / optionnel), clés `categorie_idChamp` — propre à cet exercice. */
        this.fieldsInputConfiguration = null;
    }

    genererIdUnique() {
        return 'ex_' + Date.now() + '_' + Math.random().toString(36).slice(2, 11);
    }

    genererCodeExercice(dateFin) {
        // Code = EX + année + mois (ex. EX202512)
        const str = (dateFin && typeof dateFin === 'string') ? dateFin.trim() : '';
        const match = str.match(/^(\d{4})-(\d{2})/);
        if (match) {
            return `EX${match[1]}${match[2]}`;
        }
        const date = new Date(dateFin);
        const y = date.getFullYear();
        const m = (date.getMonth() + 1).toString().padStart(2, '0');
        return `EX${y}${m}`;
    }

    calculerDuree() {
        const debut = new Date(this.dateDebut);
        const fin = new Date(this.dateFin);
        const diffTime = Math.abs(fin - debut);
        const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
        const mois = Math.floor(diffDays / 30);
        const jours = diffDays % 30;
        return { mois, jours, total: diffDays };
    }

    cloturer() {
        this.statut = 'cloture';
    }

    /** Définir le statut de dossier (en_cours, cloture). */
    setStatutDossier(statut) {
        if (['en_cours', 'cloture'].indexOf(statut) !== -1) {
            this.statut = statut;
            return true;
        }
        if (statut === 'ouvert') { this.statut = 'en_cours'; return true; }
        return false;
    }

    /** Libellé affichable du statut (En cours, Clôturé). */
    getStatutDossierLabel() {
        const labels = { en_cours: 'En cours', cloture: 'Clôturé', ouvert: 'En cours' };
        return labels[this.statut] || this.statut || 'En cours';
    }

    toJSON() {
        return {
            id: this.id,
            dateDebut: this.dateDebut,
            dateFin: this.dateFin,
            codeExercice: typeof this.codeExercice === 'string' ? this.codeExercice : (this.codeExercice != null ? String(this.codeExercice) : this.genererCodeExercice(this.dateFin)),
            statut: this.statut,
            dateCreation: this.dateCreation,
            juridique: this.juridique.toJSON(),
            social: this.social.toJSON(),
            fiscal: this.fiscal.toJSON(),
            fieldsInputConfiguration: (this.fieldsInputConfiguration && typeof this.fieldsInputConfiguration === 'object' && !Array.isArray(this.fieldsInputConfiguration))
                ? Object.assign({}, this.fieldsInputConfiguration)
                : null
        };
    }

    static fromJSON(json) {
        const exercice = new Exercice(json.dateDebut, json.dateFin);
        exercice.id = json.id;
        // Recalculer le code au format texte EX202512 (EX + année + mois)
        exercice.codeExercice = String(exercice.genererCodeExercice(json.dateFin || exercice.dateFin));
        const s = json.statut || 'ouvert';
        exercice.statut = s === 'ouvert' ? 'en_cours' : (s === 'en_cours' || s === 'cloture' ? s : 'en_cours');
        exercice.dateCreation = json.dateCreation;
        exercice.juridique = Juridique.fromJSON(json.juridique || {});
        exercice.social = Social.fromJSON(json.social || {});
        exercice.fiscal = Fiscal.fromJSON(json.fiscal || {});
        if (json.fieldsInputConfiguration && typeof json.fieldsInputConfiguration === 'object' && !Array.isArray(json.fieldsInputConfiguration)) {
            exercice.fieldsInputConfiguration = Object.assign({}, json.fieldsInputConfiguration);
        } else {
            exercice.fieldsInputConfiguration = null;
        }
        return exercice;
    }
}

// ============================================
// CLASSE CLIENT
// ============================================

class Client {
    constructor(nom, type, denomination, forme, siren, siret, rcs, contact, email, telephone, adresse, codePostal, ville, tva, remise, notes, codeInterne = null) {
        this.nom = nom || '';
        this.type = type || ''; // 'entreprise' ou 'particulier'
        this.denomination = denomination || '';
        this.forme = forme || '';
        this.siren = siren || '';
        this.siret = siret || '';
        this.rcs = rcs || '';
        this.contact = contact || '';
        this.email = email || '';
        this.telephone = telephone || '';
        this.adresse = adresse || '';
        this.codePostal = codePostal || '';
        this.ville = ville || '';
        this.tva = tva || '';
        this.remise = parseFloat(remise) || 0;
        this.notes = notes || '';
        this.codeInterne = codeInterne || this.genererCodeInterne();
        this.documents = [];
    }

    genererCodeInterne() {
        // Générer un code aléatoire de 50 caractères (lettres majuscules, minuscules, chiffres)
        const caracteres = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
        let code = '';
        for (let i = 0; i < 50; i++) {
            code += caracteres.charAt(Math.floor(Math.random() * caracteres.length));
        }
        return code;
    }

    toJSON() {
        return {
            nom: this.nom,
            type: this.type,
            denomination: this.denomination,
            forme: this.forme,
            siren: this.siren,
            siret: this.siret,
            rcs: this.rcs,
            contact: this.contact,
            email: this.email,
            telephone: this.telephone,
            adresse: this.adresse,
            codePostal: this.codePostal,
            ville: this.ville,
            tva: this.tva,
            remise: this.remise,
            notes: this.notes,
            codeInterne: this.codeInterne,
            documents: (this.documents || []).map(d => d && typeof d.toJSON === 'function' ? d.toJSON() : null).filter(Boolean)
        };
    }

    static fromJSON(json) {
        // Si c'est déjà une instance de Client, la retourner telle quelle
        if (json instanceof Client) {
            return json;
        }
        
        // Si c'est un objet simple, créer une instance de Client
        const c = new Client(
            json.nom,
            json.type,
            json.denomination,
            json.forme,
            json.siren,
            json.siret,
            json.rcs,
            json.contact,
            json.email,
            json.telephone,
            json.adresse,
            json.codePostal,
            json.ville,
            json.tva,
            json.remise,
            json.notes,
            json.codeInterne
        );
        c.documents = Array.isArray(json.documents) ? json.documents.map(d => Document.fromJSON(d)).filter(Boolean) : [];
        return c;
    }
}

// ============================================
// CLASSE SOCIÉTÉ
// ============================================

/** Formate la raison sociale en majuscules (usage officiel français). */
function formatRaisonSociale(v) {
    return (v != null ? String(v).trim() : '').toUpperCase();
}

class Societe {
    constructor(raisonSociale, siret, codeInterne = null, id = null) {
        // Pour les données legacy sans id : utiliser codeInterne pour stabilité, sinon générer
        this.id = id || (codeInterne && typeof codeInterne === 'string' ? codeInterne : null) || this.genererIdUnique();
        this.raisonSociale = formatRaisonSociale(raisonSociale);
        /** Aligné sur Informations juridiques + création société (React / JSON brut). */
        this.formeJuridique = '';
        this.siret = siret || '';
        this.codeInterne = codeInterne || this.genererCodeInterne();
        this.exercices = [];
        this.exerciceActifId = null;
        this.clients = []; // Gestion commerciale: clients de la société
        this.parametres = { // Paramètres de configuration de la société
            gestionSalaries: 'Non',
            etablissementsSecondaires: 'Non',
            filialesParticipations: 'Non'
        };
    }

    genererIdUnique() {
        return 'soc_' + Date.now() + '_' + Math.random().toString(36).slice(2, 11);
    }

    genererCodeInterne() {
        // Générer un code aléatoire de 50 caractères (lettres majuscules, minuscules, chiffres)
        const caracteres = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
        let code = '';
        for (let i = 0; i < 50; i++) {
            code += caracteres.charAt(Math.floor(Math.random() * caracteres.length));
        }
        return code;
    }

    ajouterExercice(exercice) {
        this.exercices.push(exercice);
        // Si c'est le premier exercice, le définir comme actif
        if (this.exercices.length === 1) {
            this.exerciceActifId = exercice.id;
        }
        
        // Pré-remplir automatiquement la raison sociale depuis la société
        if (this.raisonSociale && !exercice.juridique.raisonSociale) {
            exercice.juridique.raisonSociale = this.raisonSociale;
        }
        
        // Pré-remplir automatiquement le SIRET depuis la société
        if (this.siret && !exercice.juridique.siret) {
            exercice.juridique.siret = this.siret;
        }

        // Forme juridique : même source que la fiche juridique / création société
        const fjSoc = String(this.formeJuridique || '').trim();
        if (fjSoc && !String(exercice.juridique.formeJuridique || '').trim()) {
            exercice.juridique.formeJuridique = fjSoc;
        }

        return exercice;
    }

    getExerciceActif() {
        // Si aucun exercice n'existe, créer automatiquement un exercice annuel civil
        // pour l'année en cours et l'affecter comme exercice actif.
        if (!this.exercices || this.exercices.length === 0) {
            const anneeCourante = new Date().getFullYear();
            const dateDebut = `${anneeCourante}-01-01`;
            const dateFin = `${anneeCourante}-12-31`;
            const exerciceDefaut = new Exercice(dateDebut, dateFin);
            this.ajouterExercice(exerciceDefaut);
            console.log(`📅 Exercice par défaut créé automatiquement: ${dateDebut} → ${dateFin}`);
            return exerciceDefaut;
        }
        const actif = this.exercices.find(ex => ex && ex.id === this.exerciceActifId);
        if (actif) return actif;

        // Fallback robustesse: si l'ID actif est invalide/corrompu, prendre un exercice existant
        // (priorité aux exercices ouverts/en cours), puis resynchroniser exerciceActifId.
        const fallback = this.exercices.find(ex => ex && (ex.statut === 'ouvert' || ex.statut === 'en_cours'))
            || this.exercices.find(ex => !!ex);
        if (fallback && fallback.id) {
            this.exerciceActifId = fallback.id;
        }
        return fallback;
    }

    setExerciceActif(exerciceId) {
        const exercice = this.exercices.find(ex => ex.id === exerciceId);
        if (exercice) {
            this.exerciceActifId = exerciceId;
            return true;
        }
        return false;
    }

    getTousLesExercices() {
        // Dédupliquer par id puis par codeExercice (éviter 3x EX202612, 1x EX202712 → 1 par code)
        const byId = [];
        const seenId = new Set();
        for (const ex of (this.exercices || [])) {
            const id = ex && ex.id;
            if (!id || seenId.has(id)) continue;
            seenId.add(id);
            byId.push(ex);
        }
        const byCode = [];
        const actifId = this.exerciceActifId;
        for (const ex of byId) {
            const code = (ex && ex.codeExercice) || ex.id || '';
            if (!code) continue;
            const idx = byCode.findIndex(e => (e && (e.codeExercice || e.id)) === code);
            if (idx >= 0) {
                if (ex.id === actifId) byCode[idx] = ex;
            } else {
                byCode.push(ex);
            }
        }
        return byCode;
    }

    getExercicesOuverts() {
        return this.exercices.filter(ex => ex.statut === 'ouvert' || ex.statut === 'en_cours');
    }

    getExercicesClotures() {
        return this.exercices.filter(ex => ex.statut === 'cloture');
    }

    trouverExerciceParCode(code) {
        return this.exercices.find(ex => ex.codeExercice === code);
    }

    cloturerExercice(exerciceId) {
        const exercice = this.exercices.find(ex => ex.id === exerciceId);
        if (exercice) {
            exercice.cloturer();
            return true;
        }
        return false;
    }

    supprimerExercice(exerciceId) {
        const liste = this.getTousLesExercices();
        if (liste.length <= 1) return false; // interdire de supprimer le dernier exercice
        const idx = this.exercices.findIndex(ex => ex.id === exerciceId);
        if (idx === -1) return false;
        const etaitActif = this.exerciceActifId === exerciceId;
        this.exercices = this.exercices.filter(ex => ex.id !== exerciceId);
        if (etaitActif && this.exercices.length > 0) {
            this.exerciceActifId = this.exercices[0].id;
        } else if (etaitActif) {
            this.exerciceActifId = null;
        }
        return true;
    }

    toJSON() {
        const exercicesJson = this.exercices.map(ex => ex.toJSON());
        /** Table ASSOCIE : une entrée par exercice (clé = id exercice), valeur = tableau d’associés JSON. Réduit l’imbrication. */
        const associesTable = {};
        const etablissementsTable = {};
        const participationsTable = {};
        const vehiculesTable = {};
        const associesEnAttenteTable = {};
        const etablissementsEnAttenteTable = {};
        const participationsEnAttenteTable = {};
        const trajetsTable = {};
        const documentsTable = {};
        (this.exercices || []).forEach((ex) => {
            if (!ex.id || !ex.juridique) return;
            if (Array.isArray(ex.juridique.associes)) {
                associesTable[ex.id] = ex.juridique.associes.map(a => a && typeof a.toJSON === 'function' ? a.toJSON() : a).filter(Boolean);
            }
            etablissementsTable[ex.id] = Array.isArray(ex.juridique.etablissementsSecondaires) ? ex.juridique.etablissementsSecondaires.slice() : [];
            participationsTable[ex.id] = Array.isArray(ex.juridique.participations) ? ex.juridique.participations.slice() : [];
            if (Array.isArray(ex.juridique.vehicules)) {
                vehiculesTable[ex.id] = ex.juridique.vehicules.map(v => v && typeof v.toJSON === 'function' ? v.toJSON() : v).filter(Boolean);
            }
            associesEnAttenteTable[ex.id] = Array.isArray(ex.juridique.associesEnAttente) ? ex.juridique.associesEnAttente.slice() : [];
            etablissementsEnAttenteTable[ex.id] = Array.isArray(ex.juridique.etablissementsEnAttente) ? ex.juridique.etablissementsEnAttente.slice() : [];
            participationsEnAttenteTable[ex.id] = Array.isArray(ex.juridique.participationsEnAttente) ? ex.juridique.participationsEnAttente.slice() : [];
            trajetsTable[ex.id] = {
                trajets: Array.isArray(ex.juridique.trajets) ? ex.juridique.trajets.slice() : [],
                trajetsParDate: ex.juridique.trajetsParDate && typeof ex.juridique.trajetsParDate === 'object' ? Object.assign({}, ex.juridique.trajetsParDate) : {}
            };
            if (Array.isArray(ex.juridique.documents)) {
                documentsTable[ex.id] = ex.juridique.documents.map(d => d && typeof d.toJSON === 'function' ? d.toJSON() : d).filter(Boolean);
            }
        });
        return {
            id: this.id,
            raisonSociale: this.raisonSociale,
            formeJuridique: this.formeJuridique || '',
            siret: this.siret,
            codeInterne: this.codeInterne,
            exercices: exercicesJson,
            associesTable,
            etablissementsTable,
            participationsTable,
            vehiculesTable,
            associesEnAttenteTable,
            etablissementsEnAttenteTable,
            participationsEnAttenteTable,
            trajetsTable,
            documentsTable,
            exerciceActifId: this.exerciceActifId,
            clients: this.clients,
            parametres: this.parametres || {
                gestionSalaries: 'Non',
                etablissementsSecondaires: 'Non',
                filialesParticipations: 'Non',
                visualTheme: 'default'
            }
        };
    }

    static fromJSON(json) {
        const societe = new Societe(json.raisonSociale, json.siret, json.codeInterne, json.id);
        const raw = (json.exercices || []).map(ex => Exercice.fromJSON(ex));
        // Dédupliquer par codeExercice (éviter 3x EX202612 en base : ne garder qu'un exercice par code)
        const actifId = json.exerciceActifId;
        const byCode = new Map();
        for (const ex of raw) {
            const code = (ex && ex.codeExercice) || ex.id || '';
            if (!code) continue;
            const existing = byCode.get(code);
            if (!existing) {
                byCode.set(code, ex);
            } else if (ex.id === actifId) {
                byCode.set(code, ex);
            }
        }
        societe.exercices = Array.from(byCode.values());
        const rawExercices = json.exercices || [];
        const associesTable = json.associesTable && typeof json.associesTable === 'object' ? json.associesTable : null;
        societe.exercices.forEach((exercice) => {
            if (!exercice.juridique) return;
            const rawExJson = (rawExercices || []).find(function(e) { return e && (e.id === exercice.id || e.codeExercice === exercice.codeExercice); });
            const rawEx = rawExJson && rawExJson.juridique ? rawExJson.juridique : null;
            let list = [];
            if (associesTable && associesTable[exercice.id] && Array.isArray(associesTable[exercice.id])) {
                list = associesTable[exercice.id].map(a => typeof Associe !== 'undefined' ? Associe.fromJSON(a) : a).filter(Boolean);
            } else if (rawEx && Array.isArray(rawEx.associes)) {
                // Legacy : associes encore imbriqués dans l’exercice
                list = rawEx.associes.map(a => typeof Associe !== 'undefined' ? Associe.fromJSON(a) : a).filter(Boolean);
            }
            exercice.juridique.associes = list;
            exercice.juridique.nombreAssocies = list.length;
            const getFromTable = (tableKey, key, def) => {
                const t = json[tableKey] && json[tableKey][exercice.id];
                if (t != null) return Array.isArray(t) ? t : t;
                return rawEx && rawEx[key] != null ? rawEx[key] : def;
            };
            exercice.juridique.etablissementsSecondaires = getFromTable('etablissementsTable', 'etablissementsSecondaires', []);
            exercice.juridique.participations = getFromTable('participationsTable', 'participations', []);
            const veh = getFromTable('vehiculesTable', 'vehicules', null);
            exercice.juridique.vehicules = veh != null ? (typeof Vehicule !== 'undefined' && Array.isArray(veh) ? veh.map(v => Vehicule.fromJSON(v)).filter(Boolean) : veh) : [];
            exercice.juridique.associesEnAttente = getFromTable('associesEnAttenteTable', 'associesEnAttente', []);
            exercice.juridique.nombreAssociesEnAttente = (exercice.juridique.associesEnAttente || []).length;
            exercice.juridique.etablissementsEnAttente = getFromTable('etablissementsEnAttenteTable', 'etablissementsEnAttente', []);
            exercice.juridique.nombreEtablissementsEnAttente = (exercice.juridique.etablissementsEnAttente || []).length;
            exercice.juridique.participationsEnAttente = getFromTable('participationsEnAttenteTable', 'participationsEnAttente', []);
            exercice.juridique.nombreParticipationsEnAttente = (exercice.juridique.participationsEnAttente || []).length;
            const traj = json.trajetsTable && json.trajetsTable[exercice.id];
            if (traj && typeof traj === 'object') {
                exercice.juridique.trajets = Array.isArray(traj.trajets) ? traj.trajets.slice() : [];
                exercice.juridique.trajetsParDate = traj.trajetsParDate && typeof traj.trajetsParDate === 'object' ? Object.assign({}, traj.trajetsParDate) : {};
            } else if (rawEx) {
                exercice.juridique.trajets = Array.isArray(rawEx.trajets) ? rawEx.trajets.slice() : [];
                exercice.juridique.trajetsParDate = rawEx.trajetsParDate && typeof rawEx.trajetsParDate === 'object' ? Object.assign({}, rawEx.trajetsParDate) : {};
            } else {
                exercice.juridique.trajets = [];
                exercice.juridique.trajetsParDate = {};
            }
            const doc = getFromTable('documentsTable', 'documents', null);
            exercice.juridique.documents = doc != null ? (typeof Document !== 'undefined' && Array.isArray(doc) ? doc.map(d => Document.fromJSON(d)).filter(Boolean) : doc) : [];
        });
        if (societe.exercices.length > 0 && actifId) {
            const exerciceExiste = societe.exercices.find(ex => ex.id === actifId);
            societe.exerciceActifId = exerciceExiste ? actifId : societe.exercices[0].id;
        } else {
            societe.exerciceActifId = societe.exercices.length > 0 ? societe.exercices[0].id : null;
        }
        // Convertir les clients en instances de Client
        societe.clients = (json.clients || []).map(c => Client.fromJSON(c));
        {
            const defaults = {
                gestionSalaries: 'Non',
                etablissementsSecondaires: 'Non',
                filialesParticipations: 'Non',
                visualTheme: 'default',
            };
            const incoming = json.parametres && typeof json.parametres === 'object' ? json.parametres : {};
            societe.parametres = Object.assign({}, defaults, incoming);
            const vt = societe.parametres.visualTheme;
            if (vt == null || String(vt).trim() === '') {
                societe.parametres.visualTheme = 'default';
            }
        }
        const fjIn = json.formeJuridique != null ? json.formeJuridique : json.forme_juridique;
        if (fjIn != null && String(fjIn).trim()) {
            societe.formeJuridique = String(fjIn).trim();
        }
        return societe;
    }
}

// ============================================
// CLASSE DIRIGEANT (ENRICHIE)
// ============================================

class Dirigeant {
    constructor(titre, nom, prenom, email, telephone, adresse, codePostal, ville, estAssocie) {
        this.titre = titre || ''; // M. ou Mme
        this.nom = nom || '';
        this.prenom = prenom || '';
        this.email = email || '';
        this.telephone = telephone || '';
        this.adresse = adresse || '';
        this.codePostal = codePostal || '';
        this.ville = ville || '';
        this.estAssocie = estAssocie === true;
    }

    getNomComplet() {
        const titre = this.titre ? this.titre + ' ' : '';
        return `${titre}${this.prenom} ${this.nom}`.trim();
    }

    isEmailValid() {
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        return emailRegex.test(this.email);
    }

    toJSON() {
        return {
            titre: this.titre,
            nom: this.nom,
            prenom: this.prenom,
            email: this.email,
            telephone: this.telephone,
            adresse: this.adresse,
            codePostal: this.codePostal,
            ville: this.ville,
            estAssocie: this.estAssocie === true
        };
    }

    static fromJSON(json) {
        const d = new Dirigeant(json.titre, json.nom, json.prenom, json.email, json.telephone, json.adresse, json.codePostal, json.ville, json.estAssocie);
        return d;
    }
}

/**
 * SIRET normalisé pour contrôles d'unicité (chiffres uniquement, max 14).
 * @param {string|null|undefined} v
 * @returns {string}
 */
function normaliserSiretPourUnicite(v) {
    if (v == null) return '';
    return String(v).replace(/\D/g, '').slice(0, 14);
}

// ============================================
// CLASSE ADMINISTRATEUR
// ============================================

class Administrateur {
    constructor(username, password, dirigeant, role = 'user') {
        this.id = this.genererIdUnique();
        this.username = username;
        this.password = password; // En production, utiliser un hash !
        this.role = role; // 'user', 'admin', ou 'super-admin'
        this.dirigeant = dirigeant;
        /** @type {Societe[]} Liste des sociétés gérées par cet administrateur (multi-sociétés). */
        this.societes = [];
        /** Code interne de la société actuellement sélectionnée (société courante). */
        this.societeCouranteCodeInterne = null;
        /** Sur le hub « Ma société », pas de société courante tant que l’utilisateur n’en choisit pas une. */
        this.hubMaSocieteSansSocieteCourante = false;
        const d = new Date();
        this.dateCreation = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
        this.derniereConnexion = this.dateCreation;
        this.derniereDeconnexion = null;
        this.derniereConnexionParSociete = {};
        this.derniereDeconnexionParSociete = {};
        /** Historique complet des connexions/déconnexions [{type, date, societeCode, raisonSociale, userId, username, nom}] */
        this.historiqueConnexions = [];
        this.customTitles = this.getDefaultTitles(); // Titres personnalisables
        this.createdBy = null; // ID de l'admin qui a créé ce compte
        // Droits d'accès spécifiques.
        // (vide = aucun droit pour les utilisateurs non super-admin/admin ; l'accès total est géré côté hasAccessToView)
        this.permissions = [];
        /** MCD DROIT_ACCÈS_SOCIÉTÉ : liste des droits (societeCodeInterne, typeAcces: 'propriétaire'|'partagé', dateAttribution, attribuePar) */
        this.droitsAccesSociete = [];
        /**
         * Comptes délégués (createdBy) : si true, une liste vide dans droitsAccesSociete signifie « aucune société » ;
         * si false (défaut), liste vide = accès à toutes les sociétés du créateur.
         */
        this.societesAccesListeExplicite = false;
        /**
         * Compte propriétaire (!createdBy) : si true, getSocietes() ne retourne que les codes dans societesAccesCodes.
         * Ne modifie pas droitsAccesSociete (piste MCD propriétaire).
         */
        this.societesVueRestreinte = false;
        /** @type {string[]} Codes société visibles quand societesVueRestreinte (compte propriétaire). */
        this.societesAccesCodes = [];
        /** Sociétés importées (Excel) en attente de confirmation — objets plats { raisonSociale, siret, dateDebut, dateFin }. */
        this.societesEnAttente = [];
    }

    /** Retourne la liste des sociétés (pour les comptes Ma Société, celle du créateur ; filtrée par droits si besoin). */
    getSocietes() {
        if (this.createdBy && typeof dataManager !== 'undefined') {
            const createur = dataManager.findAdministrateurById(this.createdBy);
            const base = (createur && Array.isArray(createur.societes)) ? createur.societes : [];
            const droits = Array.isArray(this.droitsAccesSociete) ? this.droitsAccesSociete : [];
            if (!this.societesAccesListeExplicite && droits.length === 0) return base;
            if (this.societesAccesListeExplicite && droits.length === 0) return [];
            const allowed = new Set(droits.map(d => d && d.societeCodeInterne).filter(Boolean));
            return base.filter(s => s && allowed.has(s.codeInterne));
        }
        const own = Array.isArray(this.societes) ? this.societes : [];
        if (!this.societesVueRestreinte) return own;
        const codes = new Set((Array.isArray(this.societesAccesCodes) ? this.societesAccesCodes : []).filter(Boolean));
        if (codes.size === 0) return [];
        return own.filter(s => s && codes.has(s.codeInterne));
    }

    /**
     * Sociétés du compte sans filtre de visibilité (pour l’UI d’affectation : liste complète à proposer).
     */
    getSocietesBasePourAffectation() {
        if (this.createdBy && typeof dataManager !== 'undefined') {
            const createur = dataManager.findAdministrateurById(this.createdBy);
            return (createur && Array.isArray(createur.societes)) ? createur.societes : [];
        }
        return Array.isArray(this.societes) ? this.societes : [];
    }

    /** Société courante (celle dont le codeInterne est societeCouranteCodeInterne). MCD : (1,1) ADMIN — GÈRE — (1,n) SOCIÉTÉ. */
    get societe() {
        return this.getSocieteCourante();
    }

    /** Retourne la société courante (identifiant société courante sur ADMINISTRATEUR). */
    getSocieteCourante() {
        const list = this.getSocietes();
        if (this.hubMaSocieteSansSocieteCourante === true) {
            return null;
        }
        const want = this.societeCouranteCodeInterne != null && String(this.societeCouranteCodeInterne).trim();
        if (want) {
            const nw = want.toLowerCase();
            const codeOf = (soc) => String(soc?.codeInterne ?? soc?.code_interne ?? soc?.societeCodeInterne ?? soc?.societe_code_interne ?? '').trim().toLowerCase();
            const s = list.find(soc => soc && codeOf(soc) === nw);
            if (s) return s;
            // Code courant invalide (données corrompues) : avec plusieurs sociétés, ne pas retomber sur la 1re ligne.
            if (list.length > 1) return null;
        }
        // Une seule société : pas d’implicite sans code courant (choix explicite depuis le hub, comme pour plusieurs).
        if (list.length === 1) {
            if (!want) return null;
            const only = list[0];
            return only && String(only.codeInterne || '').trim().toLowerCase() === want.toLowerCase() ? only : null;
        }
        if (list.length > 1) return null;
        return null;
    }

    set societe(val) {
        if (val === null || val === undefined) {
            this.societeCouranteCodeInterne = null;
            return;
        }
        const code = val.codeInterne;
        if (!code) return;
        const list = this.getSocietes();
        if (!Array.isArray(list)) return;
        const idx = list.findIndex(s => s && s.codeInterne === code);
        if (idx >= 0) {
            this.societeCouranteCodeInterne = code;
            this.hubMaSocieteSansSocieteCourante = false;
            return;
        }
        if (!this.createdBy) {
            this.societes = this.societes || [];
            this.societes.push(val);
        }
        this.societeCouranteCodeInterne = code;
        this.hubMaSocieteSansSocieteCourante = false;
    }

    /** Définir la société courante par son code interne. */
    setSocieteCourante(codeInterne) {
        const list = this.getSocietes();
        const raw = codeInterne != null ? String(codeInterne).trim() : '';
        const norm = (v) => String(v || '').trim().toLowerCase();
        const match = raw ? list.find(s => s && norm(s.codeInterne) === norm(raw)) : null;
        if (!raw) {
            this.societeCouranteCodeInterne = list.length > 0 ? String(list[0].codeInterne || '').trim() || null : null;
            if (this.societeCouranteCodeInterne) this.hubMaSocieteSansSocieteCourante = false;
            return false;
        }
        if (!match) {
            return false;
        }
        this.societeCouranteCodeInterne = String(match.codeInterne || '').trim() || raw;
        this.hubMaSocieteSansSocieteCourante = false;
        return true;
    }

    /** Ajouter une société (ignoré pour comptes Ma Société). */
    addSociete(societe, dateAttribution) {
        if (this.createdBy || !societe || !societe.codeInterne) return false;
        this.societes = this.societes || [];
        if (this.societes.some(s => s && s.codeInterne === societe.codeInterne)) return false;
        const digitsNew = normaliserSiretPourUnicite(societe.siret);
        if (digitsNew.length === 14 && digitsNew !== '00000000000000') {
            const dm = typeof window !== 'undefined' ? window.dataManager : null;
            if (dm && typeof dm.getConflitSiretGlobal === 'function') {
                if (dm.getConflitSiretGlobal(digitsNew, null)) return false;
            } else if (this.societes.some(s => s && normaliserSiretPourUnicite(s.siret) === digitsNew)) {
                return false;
            }
        } else {
            const _siretNew = String(societe.siret || '').trim();
            if (_siretNew && this.societes.some(s => s && String(s.siret || '').trim() === _siretNew)) return false;
        }
        const codesSocietesAvantAjout = new Set((this.societes || []).map(s => s && s.codeInterne).filter(Boolean));
        this.societes.push(societe);
        this.societeCouranteCodeInterne = societe.codeInterne;
        this.hubMaSocieteSansSocieteCourante = false;
        if (!this.createdBy && this.societesVueRestreinte && societe.codeInterne) {
            if (!Array.isArray(this.societesAccesCodes)) this.societesAccesCodes = [];
            if (!this.societesAccesCodes.includes(societe.codeInterne)) this.societesAccesCodes.push(societe.codeInterne);
        }
        if (!Array.isArray(this.droitsAccesSociete)) this.droitsAccesSociete = [];
        if (!this.droitsAccesSociete.some(d => d && d.societeCodeInterne === societe.codeInterne)) {
            const attrib = (dateAttribution && typeof dateAttribution === 'string' && dateAttribution.trim())
                ? dateAttribution.trim()
                : new Date().toISOString();
            this.droitsAccesSociete.push({ societeCodeInterne: societe.codeInterne, typeAcces: 'propriétaire', dateAttribution: attrib, attribuePar: null });
        }
        // Comptes Ma société (createdBy) en liste d’accès explicite : si leur whitelist couvrait exactement
        // toutes les sociétés du propriétaire avant cet ajout, étendre le droit à la nouvelle fiche.
        const dmProp = typeof window !== 'undefined' ? window.dataManager : null;
        const nouveauCode = societe.codeInterne;
        const nAvant = codesSocietesAvantAjout.size;
        if (dmProp && Array.isArray(dmProp.administrateurs) && nouveauCode && nAvant > 0) {
            const ownerId = this.id;
            for (let ci = 0; ci < dmProp.administrateurs.length; ci++) {
                const child = dmProp.administrateurs[ci];
                if (!child || child.createdBy !== ownerId) continue;
                const droitsC = Array.isArray(child.droitsAccesSociete) ? child.droitsAccesSociete : [];
                if (droitsC.length === 0) continue;
                const allowed = new Set(droitsC.map(d => d && d.societeCodeInterne).filter(Boolean));
                const couvraitToutAvant = allowed.size === nAvant && [...codesSocietesAvantAjout].every(c => allowed.has(c));
                if (couvraitToutAvant && !allowed.has(nouveauCode)) {
                    child.ajouterDroitAccesPartage(nouveauCode, ownerId);
                }
            }
        }
        return true;
    }

    /** Retourne le type d'accès pour une société (propriétaire ou partagé). */
    getTypeAccesSociete(societeCodeInterne) {
        const d = (this.droitsAccesSociete || []).find(x => x && x.societeCodeInterne === societeCodeInterne);
        return d ? d.typeAcces : (this.createdBy ? 'partagé' : 'propriétaire');
    }

    /** Ajouter un droit d'accès partagé (donner l'accès à cette société à cet admin). Appelé par un autre admin. */
    ajouterDroitAccesPartage(societeCodeInterne, attribueParAdminId) {
        if (!societeCodeInterne) return false;
        this.societes = this.societes || [];
        const existe = this.droitsAccesSociete && this.droitsAccesSociete.some(d => d && d.societeCodeInterne === societeCodeInterne);
        if (existe) return true;
        if (!Array.isArray(this.droitsAccesSociete)) this.droitsAccesSociete = [];
        this.droitsAccesSociete.push({
            societeCodeInterne,
            typeAcces: 'partagé',
            dateAttribution: new Date().toISOString(),
            attribuePar: attribueParAdminId || null
        });
        return true;
    }

    /**
     * Définir les droits d'accès aux sociétés pour un compte délégué (créé via UMS).
     * @param {'all'|'whitelist'|'none'} mode
     *   - 'all'       : accès à toutes les sociétés (comportement par défaut à la création)
     *   - 'whitelist' : accès uniquement aux sociétés dont les codes sont dans `codes`
     *   - 'none'      : aucune société
     * @param {string[]} codes  Liste des codeInterne des sociétés autorisées (mode whitelist)
     * @param {string}   attribueParAdminId  Id de l'admin qui effectue l'affectation
     */
    definirDroitsAccesSocietesPartages(mode, codes, attribueParAdminId) {
        if (this.createdBy) {
            if (mode === 'all') {
                this.societesAccesListeExplicite = false;
                this.droitsAccesSociete = [];
            } else if (mode === 'none') {
                this.societesAccesListeExplicite = true;
                this.droitsAccesSociete = [];
            } else {
                var now = new Date().toISOString();
                this.societesAccesListeExplicite = true;
                this.droitsAccesSociete = (codes || []).map(function(c) {
                    return {
                        societeCodeInterne: c,
                        typeAcces: 'partagé',
                        dateAttribution: now,
                        attribuePar: attribueParAdminId || null
                    };
                });
            }
            return;
        }
        if (mode === 'all') {
            this.societesVueRestreinte = false;
            this.societesAccesCodes = [];
        } else if (mode === 'none') {
            this.societesVueRestreinte = true;
            this.societesAccesCodes = [];
        } else {
            this.societesVueRestreinte = true;
            this.societesAccesCodes = (codes || []).filter(Boolean).slice();
        }
    }

    /** Retirer une société par code interne ; met à jour la courante si besoin. */
    removeSocieteByCode(codeInterne) {
        const list = this.getSocietes();
        const isOwn = !this.createdBy && Array.isArray(this.societes);
        if (!isOwn) return false;
        const idx = (this.societes || []).findIndex(s => s && s.codeInterne === codeInterne);
        if (idx < 0) return false;
        this.societes.splice(idx, 1);
        if (Array.isArray(this.societesAccesCodes)) {
            this.societesAccesCodes = this.societesAccesCodes.filter(c => c !== codeInterne);
        }
        if (this.societeCouranteCodeInterne === codeInterne) {
            this.societeCouranteCodeInterne = this.societes.length > 0 ? this.societes[0].codeInterne : null;
        }
        return true;
    }
    
    getDefaultTitles() {
        return {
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
    }

    genererIdUnique() {
        return 'admin_' + Date.now() + '_' + Math.random().toString(36).slice(2, 11);
    }

    authenticate(password) {
        // Comparaison stricte du mot de passe
        if (!password || typeof password !== 'string') {
            return false;
        }
        
        // Comparaison exacte sans modification
        return this.password === password;
    }

    updateDerniereConnexion() {
        this.derniereConnexion = new Date().toISOString();
    }

    updateDerniereConnexionParSociete(societeCodeInterne) {
        const code = societeCodeInterne != null ? String(societeCodeInterne).trim() : '';
        if (!code) return;
        if (!this.derniereConnexionParSociete || typeof this.derniereConnexionParSociete !== 'object') {
            this.derniereConnexionParSociete = {};
        }
        this.derniereConnexionParSociete[code] = new Date().toISOString();
        this._addEntreeHistorique('connexion', code);
    }

    updateDerniereDeconnexion() {
        this.derniereDeconnexion = new Date().toISOString();
    }

    updateDerniereDeconnexionParSociete(societeCodeInterne) {
        const code = societeCodeInterne != null ? String(societeCodeInterne).trim() : '';
        if (!code) return;
        if (!this.derniereDeconnexionParSociete || typeof this.derniereDeconnexionParSociete !== 'object') {
            this.derniereDeconnexionParSociete = {};
        }
        this.derniereDeconnexionParSociete[code] = new Date().toISOString();
        this._addEntreeHistorique('déconnexion', code);
    }

    _addEntreeHistorique(type, societeCodeInterne) {
        try {
            const code = societeCodeInterne != null ? String(societeCodeInterne).trim() : '';
            const societes = typeof this.getSocietes === 'function' ? this.getSocietes() : (Array.isArray(this.societes) ? this.societes : []);
            const soc = code ? societes.find(s => s && String(s.codeInterne || '').trim() === code) : null;
            const raisonSociale = soc ? String(soc.raisonSociale || '').trim() : '';
            if (!Array.isArray(this.historiqueConnexions)) this.historiqueConnexions = [];
            this.historiqueConnexions.push({
                type: type,
                date: new Date().toISOString(),
                societeCode: code,
                raisonSociale: raisonSociale,
                userId: this.id || '',
                username: this.username || '',
                nom: this.dirigeant && typeof this.dirigeant.getNomComplet === 'function' ? this.dirigeant.getNomComplet() : ''
            });
            // Limiter à 1000 entrées (les plus récentes)
            if (this.historiqueConnexions.length > 1000) {
                this.historiqueConnexions = this.historiqueConnexions.slice(-1000);
            }
        } catch (_) {}
    }

    isAdmin() {
        // Admin inclut aussi le super-admin pour compatibilité
        return this.role === 'admin' || this.role === 'super-admin';
    }

    isSuperAdmin() {
        return this.role === 'super-admin';
    }

    getDefaultHeaderConfig() {
        return { statut: true };
    }

    toJSON() {
        const rawSocietes = Array.isArray(this.societes) ? this.societes : [];
        return {
            id: this.id,
            username: this.username,
            password: this.password,
            role: this.role,
            dirigeant: this.dirigeant.toJSON(),
            societes: rawSocietes.map(s => s && typeof s.toJSON === 'function' ? s.toJSON() : null).filter(Boolean),
            societeCouranteCodeInterne: this.societeCouranteCodeInterne || null,
            hubMaSocieteSansSocieteCourante: this.hubMaSocieteSansSocieteCourante === true,
            customTitles: this.customTitles,
            headerConfig: this.headerConfig || this.getDefaultHeaderConfig(),
            createdBy: this.createdBy,
            permissions: this.permissions,
            sirets: this.sirets || [],
            siretsHistory: this.siretsHistory || [],
            active: this.active !== false,
            dateEntree: this.dateEntree || null,
            dateSortie: this.dateSortie || null,
            activationHistory: this.activationHistory || [],
            dateCreation: this.dateCreation,
            derniereConnexion: this.derniereConnexion,
            derniereDeconnexion: this.derniereDeconnexion || null,
            derniereConnexionParSociete: this.derniereConnexionParSociete && typeof this.derniereConnexionParSociete === 'object' ? Object.assign({}, this.derniereConnexionParSociete) : {},
            derniereDeconnexionParSociete: this.derniereDeconnexionParSociete && typeof this.derniereDeconnexionParSociete === 'object' ? Object.assign({}, this.derniereDeconnexionParSociete) : {},
            historiqueConnexions: Array.isArray(this.historiqueConnexions) ? this.historiqueConnexions.slice() : [],
            societesAccesListeExplicite: this.societesAccesListeExplicite === true,
            societesVueRestreinte: this.societesVueRestreinte === true,
            societesAccesCodes: Array.isArray(this.societesAccesCodes) ? this.societesAccesCodes.slice() : [],
            droitsAccesSociete: Array.isArray(this.droitsAccesSociete) ? this.droitsAccesSociete.slice() : [],
            linkedWorkspaceIds: Array.isArray(this.linkedWorkspaceIds)
                ? this.linkedWorkspaceIds.map((x) => String(x).trim()).filter(Boolean)
                : [],
            societesEnAttente: Array.isArray(this.societesEnAttente) ? this.societesEnAttente.map(function (p) {
                if (!p || typeof p !== 'object') return null;
                return {
                    raisonSociale: p.raisonSociale || '',
                    siret: p.siret || '',
                    dateDebut: p.dateDebut || '',
                    dateFin: p.dateFin || '',
                    dateImport: p.dateImport || ''
                };
            }).filter(Boolean) : []
        };
    }

    static fromJSON(json) {
        const dirigeant = Dirigeant.fromJSON(json.dirigeant);
        const admin = new Administrateur(json.username, json.password, dirigeant, json.role || 'user');
        admin.id = json.id;
        admin.dateCreation = json.dateCreation;
        admin.derniereConnexion = json.derniereConnexion;
        admin.derniereDeconnexion = json.derniereDeconnexion || null;
        admin.derniereConnexionParSociete = json.derniereConnexionParSociete && typeof json.derniereConnexionParSociete === 'object' ? Object.assign({}, json.derniereConnexionParSociete) : {};
        admin.derniereDeconnexionParSociete = json.derniereDeconnexionParSociete && typeof json.derniereDeconnexionParSociete === 'object' ? Object.assign({}, json.derniereDeconnexionParSociete) : {};
        admin.historiqueConnexions = Array.isArray(json.historiqueConnexions) ? json.historiqueConnexions.slice() : [];
        // Restaurer le flag "aucune société choisie" AVANT de résoudre societeCouranteCodeInterne
        // (indispensable pour ne pas forcer la 1ère société quand l'utilisateur est dans le hub sans choix)
        admin.hubMaSocieteSansSocieteCourante = json.hubMaSocieteSansSocieteCourante === true;

        // Multi-sociétés : ancien format (societe) ou nouveau (societes + societeCouranteCodeInterne)
        if (Array.isArray(json.societes) && json.societes.length > 0) {
            admin.societes = json.societes.map(s => Societe.fromJSON(s));
            // Ne pas fallback sur la 1ère société si l'utilisateur avait explicitement choisi "aucune société"
            admin.societeCouranteCodeInterne = json.societeCouranteCodeInterne
                || (admin.hubMaSocieteSansSocieteCourante ? null : (admin.societes[0] && admin.societes[0].codeInterne) || null);
        } else if (json.societe) {
            const s = Societe.fromJSON(json.societe);
            admin.societes = [s];
            admin.societeCouranteCodeInterne = s.codeInterne || null;
        }
        if (admin.societeCouranteCodeInterne != null) {
            admin.societeCouranteCodeInterne = String(admin.societeCouranteCodeInterne).trim() || null;
        }
        admin.customTitles = json.customTitles || admin.getDefaultTitles();
        admin.headerConfig = Object.assign(
            {},
            typeof admin.getDefaultHeaderConfig === 'function' ? admin.getDefaultHeaderConfig() : {},
            json.headerConfig && typeof json.headerConfig === 'object' ? json.headerConfig : {}
        );
        admin.createdBy = json.createdBy || null;
        admin.permissions = json.permissions || [];
        admin.sirets = Array.isArray(json.sirets) ? json.sirets : [];
        admin.siretsHistory = Array.isArray(json.siretsHistory) ? json.siretsHistory : [];
        admin.active = json.active !== false;
        admin.dateEntree = json.dateEntree || null;
        admin.dateSortie = json.dateSortie || null;
        admin.activationHistory = Array.isArray(json.activationHistory) ? json.activationHistory : [];
        admin.droitsAccesSociete = Array.isArray(json.droitsAccesSociete) ? json.droitsAccesSociete.slice() : [];
        admin.linkedWorkspaceIds = Array.isArray(json.linkedWorkspaceIds)
            ? json.linkedWorkspaceIds.map((x) => String(x).trim()).filter(Boolean)
            : [];
        admin.societesAccesListeExplicite = json.societesAccesListeExplicite === true;
        admin.societesVueRestreinte = json.societesVueRestreinte === true;
        admin.societesAccesCodes = Array.isArray(json.societesAccesCodes) ? json.societesAccesCodes.filter(Boolean).slice() : [];
        admin.societesEnAttente = Array.isArray(json.societesEnAttente) ? json.societesEnAttente.map(function (p) {
            if (!p || typeof p !== 'object') return null;
            return {
                raisonSociale: p.raisonSociale || '',
                siret: p.siret || '',
                dateDebut: p.dateDebut || '',
                dateFin: p.dateFin || '',
                dateImport: p.dateImport || ''
            };
        }).filter(Boolean) : [];
        if (admin.droitsAccesSociete.length === 0 && Array.isArray(admin.societes) && admin.societes.length > 0) {
            admin.droitsAccesSociete = admin.societes.map(s => s && s.codeInterne ? {
                societeCodeInterne: s.codeInterne,
                typeAcces: admin.createdBy ? 'partagé' : 'propriétaire',
                dateAttribution: new Date().toISOString(),
                attribuePar: admin.createdBy || null
            } : null).filter(Boolean);
        }
        return admin;
    }
}

// ============================================
// CLASSE COMPTE_ÉTABLISSEMENT (MCD 1.21)
// ============================================
// Compte de connexion pour une personne rattachée à un établissement ; espace personnel limité à l'établissement / société.

class CompteEtablissement {
    constructor(username, password, nom, prenom, email, etablissementCodeInterne, societeCodeInterne, exerciceId) {
        this.id = 'compte_etab_' + Date.now() + '_' + Math.random().toString(36).slice(2, 11);
        this.username = username;
        this.password = password;
        this.nom = nom || '';
        this.prenom = prenom || '';
        this.email = email || '';
        this.etablissementCodeInterne = etablissementCodeInterne || null;
        this.societeCodeInterne = societeCodeInterne || null;
        this.exerciceId = exerciceId || null;
        const d = new Date();
        this.dateCreation = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
        this.derniereConnexion = this.dateCreation;
        this.derniereDeconnexion = null;
        this.active = true;
        this.espacePersonnel = {}; // préférences, vue courante, etc.
    }

    authenticate(password) {
        if (!password || typeof password !== 'string') return false;
        return this.password === password;
    }

    updateDerniereConnexion() {
        this.derniereConnexion = new Date().toISOString();
    }

    updateDerniereDeconnexion() {
        this.derniereDeconnexion = new Date().toISOString();
    }

    toJSON() {
        return {
            id: this.id,
            username: this.username,
            password: this.password,
            nom: this.nom,
            prenom: this.prenom,
            email: this.email,
            etablissementCodeInterne: this.etablissementCodeInterne,
            societeCodeInterne: this.societeCodeInterne,
            exerciceId: this.exerciceId,
            dateCreation: this.dateCreation,
            derniereConnexion: this.derniereConnexion,
            derniereDeconnexion: this.derniereDeconnexion || null,
            active: this.active !== false,
            espacePersonnel: this.espacePersonnel && typeof this.espacePersonnel === 'object' ? this.espacePersonnel : {}
        };
    }

    static fromJSON(json) {
        if (!json || !json.id) return null;
        const c = new CompteEtablissement(
            json.username,
            json.password,
            json.nom,
            json.prenom,
            json.email,
            json.etablissementCodeInterne,
            json.societeCodeInterne,
            json.exerciceId
        );
        c.id = json.id;
        c.dateCreation = json.dateCreation || c.dateCreation;
        c.derniereConnexion = json.derniereConnexion || null;
        c.derniereDeconnexion = json.derniereDeconnexion || null;
        c.active = json.active !== false;
        c.espacePersonnel = json.espacePersonnel && typeof json.espacePersonnel === 'object' ? json.espacePersonnel : {};
        return c;
    }
}

// ============================================
// AUDIT / HISTORIQUE (MCD ÉVÉNEMENT_AUDIT)
// ============================================
// Règle : Les modifications importantes (société, associés, exercice) sont tracées (qui, quand, quoi).
// Entité : id, date, adminId, entité, action, ancienne_valeur, nouvelle_valeur (+ societeCodeInterne, exerciceId optionnels)

const FINAXIS_AUDIT_KEY = (typeof STORAGE_KEYS !== 'undefined' && STORAGE_KEYS.FINAXIS_AUDIT) ? STORAGE_KEYS.FINAXIS_AUDIT : 'finaxis_audit';
const FINAXIS_AUDIT_MAX_EVENTS = 5000;
const FINAXIS_VERSION_HISTORY_KEY = (typeof STORAGE_KEYS !== 'undefined' && STORAGE_KEYS.FINAXIS_VERSION_HISTORY) ? STORAGE_KEYS.FINAXIS_VERSION_HISTORY : 'finaxis_version_history';
const FINAXIS_VERSION_HISTORY_MAX = 20;
const KEY_ADMIN_ACCOUNTS = (typeof STORAGE_KEYS !== 'undefined' && STORAGE_KEYS.ADMIN_ACCOUNTS) ? STORAGE_KEYS.ADMIN_ACCOUNTS : 'adminAccounts';
const KEY_CURRENT_USER_ID = (typeof STORAGE_KEYS !== 'undefined' && STORAGE_KEYS.CURRENT_USER_ID) ? STORAGE_KEYS.CURRENT_USER_ID : 'currentUserId';
const KEY_VIEW_FIELDS_CONFIG = (typeof STORAGE_KEYS !== 'undefined' && STORAGE_KEYS.VIEW_FIELDS_CONFIG) ? STORAGE_KEYS.VIEW_FIELDS_CONFIG : 'finaxis_view_fields_config';

// ============================================
// DATA MANAGER - GESTION CENTRALISÉE
// ============================================

class DataManager {
    constructor() {
        this.administrateurs = [];
        this.comptesEtablissement = [];
        this.currentAdminId = null;
        /** 'administrateur' | 'compteEtablissement' | null */
        this.currentUserType = null;
        this.currentCompteEtablissementId = null;
        this._initialized = false;
        /** @type {Array<{id:string, date:string, adminId:string, entity:string, action:string, ancienne_valeur:any, nouvelle_valeur:any, societeCodeInterne?:string, exerciceId?:string}>} */
        this.auditEvents = [];
        /** Config Gestion des champs (titres vues, titres modules, champs) – partagée pour tous les comptes */
        this.viewFieldsConfig = null;
    }

    /**
     * Initialiser (charger données) - à appeler après storageManager.init() si stockage cloud
     */
    initialize() {
        if (this._initialized) return;
        this.loadFromLocalStorage();
        if (typeof window.MigrationManager !== 'undefined' && typeof window.MigrationManager.runDataManagerMigrations === 'function') {
            window.MigrationManager.runDataManagerMigrations(this);
        } else {
            this.migrerMultiSocietes();
            this.migrerUtilisateursMaSocieteSocietePartagee();
            this.migrerCodesInternes();
            this.migrerPremierExerciceAnneeCivile();
            this.migrerCodeExerciceFormat();
            this.migrerSupprimerSocietesInvalides();
            this.migrerViewFieldsConfigVersGlobal();
            this.migrerJuridiqueDepuisFicheEtablissementLiee();
        }
        this._initialized = true;
    }

    /**
     * Migration multi-sociétés : s'assurer que chaque admin a societes[] et societeCouranteCodeInterne
     * (fromJSON gère déjà l'ancien format societe → societes ; cette migration nettoie les cas résiduels)
     */
    migrerMultiSocietes() {
        if (typeof logger !== 'undefined') {
            logger.migration('Migration multi-sociétés (vérification)...');
        } else {
            console.log('🔄 Migration multi-sociétés...');
        }
        let nb = 0;
        this.administrateurs.forEach(admin => {
            if (admin.createdBy) return;
            if (!Array.isArray(admin.societes)) admin.societes = [];
            if (admin.societes.length === 0 && admin.societeCouranteCodeInterne) {
                admin.societeCouranteCodeInterne = null;
                nb++;
            }
            if (!admin.societeCouranteCodeInterne && admin.societes.length > 0) {
                // Ne pas auto-sélectionner si l'utilisateur est dans le hub sans société choisie
                // ET si le flag est bien restauré (sinon risque de perte de session)
                if (admin.hubMaSocieteSansSocieteCourante !== true) {
                    admin.societeCouranteCodeInterne = admin.societes[0].codeInterne;
                    nb++;
                }
            }
            // Une seule société : aligner le code courant seulement si l’admin n’est pas en mode « Ma société sans société choisie ».
            if (admin.societes.length === 1 && admin.societes[0] && admin.hubMaSocieteSansSocieteCourante !== true) {
                const codeSeul = String(admin.societes[0].codeInterne || '').trim();
                if (codeSeul && String(admin.societeCouranteCodeInterne || '').trim() !== codeSeul) {
                    admin.societeCouranteCodeInterne = codeSeul;
                    nb++;
                }
            }
        });
        if (nb > 0) this.saveToLocalStorage();
    }

    // ============================================
    // MIGRATION CODES INTERNES
    // ============================================

    /**
     * Génère un code interne unique (50 caractères) pour établissements, participations, etc.
     * Utilisé pour les entités sans classe dédiée.
     */
    static genererCodeInterneEntite() {
        const caracteres = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
        let code = '';
        for (let i = 0; i < 50; i++) {
            code += caracteres.charAt(Math.floor(Math.random() * caracteres.length));
        }
        return code;
    }

    /**
     * Migrer le premier exercice de toutes les sociétés pour qu'il corresponde à l'année civile
     * (1er janvier - 31 décembre)
     */
    /**
     * Migrer et supprimer les sociétés invalides (sans raison sociale ni SIRET valides)
     * Cette fonction réinitialise la base pour respecter la condition : une société doit avoir
     * au moins raison sociale et SIRET valides pour être considérée comme existante
     */
    migrerSupprimerSocietesInvalides() {
        if (typeof logger !== 'undefined') {
            logger.migration('Migration : Suppression des sociétés invalides (sans raison sociale ni SIRET)...');
        } else {
            console.log('🔄 Migration : Suppression des sociétés invalides (sans raison sociale ni SIRET)...');
        }
        
        let nombreSupprime = 0;
        
        this.administrateurs.forEach(admin => {
            if (admin.createdBy) return; // Ne traiter que les propriétaires de sociétés
            const societes = Array.isArray(admin.societes) ? admin.societes : [];
            for (let i = societes.length - 1; i >= 0; i--) {
                const s = societes[i];
                if (!s) continue;
                const hasRaisonSociale = s.raisonSociale && s.raisonSociale.trim() !== '';
                const siretNormDM = (s.siret || '').replace(/\D/g, '');
                const hasSiret = s.siret && s.siret.trim() !== '' && /^\d{14}$/.test(siretNormDM) && siretNormDM !== '00000000000000';
                if (!hasRaisonSociale || !hasSiret) {
                    console.log(`📅 Suppression société invalide pour ${admin.username}: ${s.raisonSociale || 'Sans nom'}`);
                    const codeRemoved = s.codeInterne;
                    societes.splice(i, 1);
                    if (admin.societeCouranteCodeInterne === codeRemoved) {
                        admin.societeCouranteCodeInterne = societes.length > 0 ? societes[0].codeInterne : null;
                    }
                    nombreSupprime++;
                }
            }
        });
        
        if (nombreSupprime > 0) {
            // Sauvegarder les modifications
            this.saveToLocalStorage();
            if (typeof logger !== 'undefined') {
                logger.migration(`Migration terminée: ${nombreSupprime} société(s) invalide(s) supprimée(s)`);
            } else {
                console.log(`✅ Migration terminée: ${nombreSupprime} société(s) invalide(s) supprimée(s)`);
            }
        } else {
            if (typeof logger !== 'undefined') {
                logger.migration('Aucune société invalide trouvée - toutes les sociétés sont valides');
            } else {
                console.log('✅ Aucune société invalide trouvée - toutes les sociétés sont valides');
            }
        }
    }

    migrerPremierExerciceAnneeCivile() {
        if (typeof logger !== 'undefined') {
            logger.migration('Migration premier exercice → année civile (1er janvier - 31 décembre)...');
        } else {
            console.log('🔄 Migration premier exercice → année civile (1er janvier - 31 décembre)...');
        }
        
        let nombreCorrige = 0;
        
        this.administrateurs.forEach(admin => {
            if (admin.createdBy) return;
            const societes = Array.isArray(admin.societes) ? admin.societes : [];
            societes.forEach(societe => {
            if (!societe || !societe.exercices || societe.exercices.length === 0) {
                return; // Pas d'exercices
            }
            
            // Récupérer le premier exercice (trié par date de début)
            const exercices = societe.getTousLesExercices ? societe.getTousLesExercices() : (societe.exercices || []);
            if (exercices.length === 0) {
                return;
            }
            
            // Trier par date de début pour trouver le premier exercice chronologiquement
            const exercicesTries = [...exercices].sort((a, b) => {
                return new Date(a.dateDebut) - new Date(b.dateDebut);
            });
            
            const premierExercice = exercicesTries[0];
            
            // Vérifier si le premier exercice correspond à l'année civile
            const dateDebut = premierExercice.dateDebut;
            const dateFin = premierExercice.dateFin;
            
            // Extraire l'année de la date de début
            const anneeDebut = new Date(dateDebut).getFullYear();
            const jourDebut = new Date(dateDebut).getDate();
            const moisDebut = new Date(dateDebut).getMonth() + 1;
            
            const anneeFin = new Date(dateFin).getFullYear();
            const jourFin = new Date(dateFin).getDate();
            const moisFin = new Date(dateFin).getMonth() + 1;
            
            // Vérifier si c'est déjà une année civile (1er janvier - 31 décembre) ET de l'année courante
            const anneeCourante = new Date().getFullYear();
            const estAnneeCivileCourante = (jourDebut === 1 && moisDebut === 1 && jourFin === 31 && moisFin === 12 && anneeDebut === anneeFin && anneeDebut === anneeCourante);
            
            if (!estAnneeCivileCourante) {
                // Toujours utiliser l'année de la date du jour (année courante) pour le premier exercice
                const dateDebutAttendue = `${anneeCourante}-01-01`;
                const dateFinAttendue = `${anneeCourante}-12-31`;
                
                console.log(`📅 Correction premier exercice pour ${admin.username}:`);
                console.log(`   Ancien: ${dateDebut} → ${dateFin}`);
                console.log(`   Nouveau: ${dateDebutAttendue} → ${dateFinAttendue} (année courante: ${anneeCourante})`);
                
                // Corriger les dates
                premierExercice.dateDebut = dateDebutAttendue;
                premierExercice.dateFin = dateFinAttendue;
                
                // Régénérer le code exercice basé sur la nouvelle date de fin (décembre = 12)
                premierExercice.codeExercice = premierExercice.genererCodeExercice(dateFinAttendue);
                
                nombreCorrige++;
            }
            }); // fin societes.forEach
        }); // fin administrateurs.forEach
        
        if (nombreCorrige > 0) {
            // Sauvegarder les modifications
            this.saveToLocalStorage();
            if (typeof logger !== 'undefined') {
                logger.migration(`Migration terminée: ${nombreCorrige} premier(s) exercice(s) corrigé(s) pour année civile`);
            } else {
                console.log(`✅ Migration terminée: ${nombreCorrige} premier(s) exercice(s) corrigé(s) pour année civile`);
            }
        } else {
            if (typeof logger !== 'undefined') {
                logger.migration('Aucune correction nécessaire - tous les premiers exercices sont déjà en année civile');
            } else {
                console.log('✅ Aucune correction nécessaire - tous les premiers exercices sont déjà en année civile');
            }
        }
    }

    /**
     * Migrer le champ codeExercice au format EX202512 (EX + année + mois) pour tout le code et toutes les vues.
     * Recalcule le code de chaque exercice à partir de dateFin ; convertit EXOS..., etc. vers EX...
     */
    migrerCodeExerciceFormat() {
        if (typeof logger !== 'undefined') {
            logger.migration('Migration code exercice → format EX (tous exercices, toutes vues)...');
        } else {
            console.log('🔄 Migration code exercice → format EX (tous exercices)...');
        }
        const formatEX = /^EX\d{6}$/; // EX202512
        let nombreCorrige = 0;
        this.administrateurs.forEach(admin => {
            if (admin.createdBy) return;
            let societes = Array.isArray(admin.societes) ? admin.societes : [];
            if (societes.length === 0 && admin.societe) societes = [admin.societe];
            societes.forEach(societe => {
            if (!societe || !Array.isArray(societe.exercices)) return;
            societe.exercices.forEach(exercice => {
                if (!exercice.dateFin) return;
                const generer = typeof exercice.genererCodeExercice === 'function'
                    ? exercice.genererCodeExercice.bind(exercice)
                    : null;
                if (!generer) return;
                const nouveauCode = generer(exercice.dateFin);
                const codeActuel = typeof exercice.codeExercice === 'string' ? exercice.codeExercice.trim() : (exercice.codeExercice != null ? String(exercice.codeExercice) : '');
                const dejaEX = formatEX.test(codeActuel);
                if (!dejaEX || codeActuel !== nouveauCode) {
                    const ancien = codeActuel || '(vide)';
                    exercice.codeExercice = nouveauCode;
                    nombreCorrige++;
                    if (typeof logger !== 'undefined') {
                        logger.migration(`   ${ancien} → ${nouveauCode}`);
                    } else {
                        console.log(`   📅 ${ancien} → ${nouveauCode}`);
                    }
                }
                if (typeof exercice.codeExercice !== 'string') {
                    exercice.codeExercice = String(nouveauCode);
                    nombreCorrige++;
                }
            });
            }); // fin societes.forEach
        });
        if (nombreCorrige > 0) {
            this.saveToLocalStorage();
            if (typeof logger !== 'undefined') {
                logger.migration(`Migration code exercice terminée: ${nombreCorrige} code(s) migré(s)`);
            } else {
                console.log(`✅ Migration code exercice terminée: ${nombreCorrige} code(s) migré(s)`);
            }
        }
        this._migrerClesStorageEXOSversEX();
    }

    /**
     * Renomme les clés storage (localStorage / StorageManager) contenant EXOS en EX
     * (ex. echeanceRetardSent_EXOS202612_... → echeanceRetardSent_EX202612_...)
     */
    _migrerClesStorageEXOSversEX() {
        try {
            const keys = typeof StorageManager !== 'undefined' && StorageManager.getAllKeys
                ? StorageManager.getAllKeys()
                : (typeof localStorage !== 'undefined' ? Object.keys(localStorage) : []);
            const aMigrer = keys.filter(k => k && k.includes('EXOS'));
            if (aMigrer.length === 0) return;
            let nb = 0;
            const setItem = typeof StorageManager !== 'undefined' && StorageManager.setItem
                ? (k, v) => StorageManager.setItem(k, v)
                : (k, v) => localStorage.setItem(k, v);
            const getItem = typeof StorageManager !== 'undefined' && StorageManager.getItem
                ? (k) => StorageManager.getItem(k)
                : (k) => localStorage.getItem(k);
            const removeItem = typeof StorageManager !== 'undefined' && StorageManager.removeItem
                ? (k) => StorageManager.removeItem(k)
                : (k) => localStorage.removeItem(k);
            aMigrer.forEach(oldKey => {
                const newKey = oldKey.replace(/EXOS(\d{6})/g, 'EX$1');
                if (newKey === oldKey) return;
                const v = getItem(oldKey);
                if (v != null) {
                    setItem(newKey, v);
                    removeItem(oldKey);
                    nb++;
                }
            });
            if (nb > 0) {
                if (typeof logger !== 'undefined') logger.migration(`Clés storage EXOS→EX: ${nb} migrée(s)`);
                else console.log(`✅ Clés storage EXOS→EX: ${nb} migrée(s)`);
            }
        } catch (e) { console.warn('migrerClesStorageEXOSversEX:', e); }
    }

    migrerCodesInternes() {
        if (typeof logger !== 'undefined') {
            logger.migration('Vérification des codes internes (sociétés, clients, associés, établissements, participations)...');
        } else {
            console.log('🔄 Vérification des codes internes (sociétés, clients, associés, établissements, participations)...');
        }
        
        let comptesModifies = 0;
        let clientsModifies = 0;
        let associesModifies = 0;
        let etablissementsModifies = 0;
        let participationsModifies = 0;

        this.administrateurs.forEach(admin => {
            if (admin.createdBy) return;
            const societes = Array.isArray(admin.societes) ? admin.societes : [];
            societes.forEach(societe => {
                if (!societe) return;
                // Migrer l'ID : s'assurer que chaque société a un id unique
                if (!societe.id || typeof societe.id !== 'string' || !societe.id.startsWith('soc_')) {
                    societe.id = societe.genererIdUnique ? societe.genererIdUnique() : ('soc_' + Date.now() + '_' + Math.random().toString(36).slice(2, 11));
                    comptesModifies++;
                }
                // Vérifier si la société n'a pas de code interne ou si le code est invalide (pas 50 caractères)
                const codeInterne = societe.codeInterne;
                if (!codeInterne || typeof codeInterne !== 'string' || codeInterne.length !== 50) {
                    console.log(`🔑 Génération code interne pour la société: ${societe.raisonSociale || 'Sans nom'}`);
                    
                    // Générer un nouveau code interne
                    societe.codeInterne = societe.genererCodeInterne ? societe.genererCodeInterne() : DataManager.genererCodeInterneEntite();
                    comptesModifies++;
                    
                    console.log(`   ✓ Code généré: ${societe.codeInterne.substring(0, 20)}...`);
                }
                
                // Migrer les codes internes des clients
                if (societe.clients && Array.isArray(societe.clients)) {
                    societe.clients.forEach((client, idx) => {
                        // Convertir en instance de Client si ce n'est pas déjà le cas
                        if (!(client instanceof Client)) {
                            societe.clients[idx] = Client.fromJSON(client);
                        }
                        
                        // Vérifier et générer le code interne si manquant ou invalide
                        const clientCodeInterne = societe.clients[idx].codeInterne;
                        if (!clientCodeInterne || typeof clientCodeInterne !== 'string' || clientCodeInterne.length !== 50) {
                            societe.clients[idx].codeInterne = societe.clients[idx].genererCodeInterne();
                            clientsModifies++;
                            console.log(`   ✓ Code client généré pour: ${societe.clients[idx].nom || 'Client sans nom'}`);
                        }
                    });
                }

                // Migrer les codes internes des associés (par exercice)
                if (societe.exercices && Array.isArray(societe.exercices) && typeof Associe !== 'undefined') {
                    societe.exercices.forEach(exercice => {
                        if (exercice.juridique && exercice.juridique.associes && Array.isArray(exercice.juridique.associes)) {
                            exercice.juridique.associes.forEach((associe, idx) => {
                                const estInstance = associe && typeof associe.genererCodeInterne === 'function';
                                const a = estInstance ? associe : Associe.fromJSON(associe || {});
                                if (!estInstance) exercice.juridique.associes[idx] = a;
                                const associeCodeInterne = a.codeInterne;
                                if (!associeCodeInterne || typeof associeCodeInterne !== 'string' || associeCodeInterne.length !== 50) {
                                    a.codeInterne = a.genererCodeInterne();
                                    exercice.juridique.associes[idx] = a;
                                    associesModifies++;
                                }
                            });
                        }
                        // Migrer les codes internes des établissements
                        if (exercice.juridique && exercice.juridique.etablissementsSecondaires && Array.isArray(exercice.juridique.etablissementsSecondaires)) {
                            exercice.juridique.etablissementsSecondaires.forEach((etab, idx) => {
                                const e = exercice.juridique.etablissementsSecondaires[idx];
                                if (!e) return;
                                if (!e.codeInterne || typeof e.codeInterne !== 'string' || e.codeInterne.length !== 50) {
                                    e.codeInterne = DataManager.genererCodeInterneEntite();
                                    etablissementsModifies++;
                                }
                                if (e.etablissementLie === undefined) e.etablissementLie = false;
                                if (!Array.isArray(e.etablissementLiens)) e.etablissementLiens = [];
                            });
                        }
                        // Migrer les codes internes des participations (filiales / participations)
                        if (exercice.juridique && exercice.juridique.participations && Array.isArray(exercice.juridique.participations)) {
                            exercice.juridique.participations.forEach((part, idx) => {
                                const p = exercice.juridique.participations[idx];
                                if (!p) return;
                                if (!p.codeInterne || typeof p.codeInterne !== 'string' || p.codeInterne.length !== 50) {
                                    p.codeInterne = DataManager.genererCodeInterneEntite();
                                    participationsModifies++;
                                }
                                if (p.participationLie === undefined) p.participationLie = false;
                                if (!Array.isArray(p.participationLiens)) p.participationLiens = [];
                            });
                        }
                    });
                }
            }); // fin societes.forEach
        });

        if (comptesModifies > 0 || clientsModifies > 0 || associesModifies > 0 || etablissementsModifies > 0 || participationsModifies > 0) {
            this.saveToLocalStorage();
            if (typeof logger !== 'undefined') {
                logger.migration(`Migration terminée: ${comptesModifies} société(s), ${clientsModifies} client(s), ${associesModifies} associé(s), ${etablissementsModifies} établissement(s), ${participationsModifies} participation(s) régularisé(s)`);
            } else {
                console.log(`✅ Migration terminée: ${comptesModifies} société(s), ${clientsModifies} client(s), ${associesModifies} associé(s), ${etablissementsModifies} établissement(s), ${participationsModifies} participation(s) régularisé(s)`);
            }
        } else {
            if (typeof logger !== 'undefined') {
                logger.migration('Tous les codes internes sont à jour');
            } else {
                console.log('✅ Tous les codes internes sont à jour');
            }
        }

        return comptesModifies + clientsModifies + associesModifies + etablissementsModifies + participationsModifies;
    }

    // ============================================
    // GESTION LOCALSTORAGE
    // ============================================

    loadFromLocalStorage() {
        try {
            const storage = (typeof getActiveStorage === 'function' ? getActiveStorage() : null) || { getItem: (k) => (typeof localStorage !== 'undefined' ? localStorage.getItem(k) : null) };
            const data = storage.getItem(KEY_ADMIN_ACCOUNTS);
            if (data) {
                const parsed = JSON.parse(data);
                if (Array.isArray(parsed)) {
                    this.administrateurs = parsed.map(a => Administrateur.fromJSON(a));
                    this.comptesEtablissement = [];
                    this.viewFieldsConfig = null;
                } else if (parsed && Array.isArray(parsed.administrateurs)) {
                    this.administrateurs = parsed.administrateurs.map(a => Administrateur.fromJSON(a));
                    this.comptesEtablissement = Array.isArray(parsed.comptesEtablissement)
                        ? parsed.comptesEtablissement.map(c => CompteEtablissement.fromJSON(c)).filter(Boolean)
                        : [];
                    this.viewFieldsConfig = (parsed.viewFieldsConfig != null && typeof parsed.viewFieldsConfig === 'object') ? parsed.viewFieldsConfig : null;
                } else {
                    this.administrateurs = [];
                    this.comptesEtablissement = [];
                    this.viewFieldsConfig = null;
                }
                if (typeof logger !== 'undefined') {
                    logger.data(`Données chargées: ${this.administrateurs.length} comptes admin, ${this.comptesEtablissement.length} comptes établissement`);
                } else {
                    console.log('✅ Données chargées:', this.administrateurs.length, 'comptes admin,', this.comptesEtablissement.length, 'comptes établissement');
                }
                this.migrerUtilisateursMaSocieteSocietePartagee();
            } else {
                console.log('ℹ️ Aucune donnée existante');
                this.administrateurs = [];
                this.comptesEtablissement = [];
            }
            this.loadAuditFromStorage();
        } catch (error) {
            console.error('❌ Erreur chargement données:', error);
            this.administrateurs = [];
            this.comptesEtablissement = [];
        }
    }

    /** Charger l'historique d'audit depuis le stockage (clé finaxis_audit). */
    loadAuditFromStorage() {
        try {
            const storage = (typeof getActiveStorage === 'function' ? getActiveStorage() : null) || { getItem: (k) => (typeof localStorage !== 'undefined' ? localStorage.getItem(k) : null) };
            const data = storage.getItem(FINAXIS_AUDIT_KEY);
            if (data) {
                const parsed = typeof data === 'string' ? JSON.parse(data) : data;
                this.auditEvents = Array.isArray(parsed) ? parsed : [];
            } else {
                this.auditEvents = [];
            }
        } catch (e) {
            console.warn('Audit: erreur chargement', e);
            this.auditEvents = [];
        }
    }

    /** Sauvegarder l'historique d'audit (clé finaxis_audit, indépendante de adminAccounts). */
    saveAuditToStorage() {
        try {
            const storage = (typeof getActiveStorage === 'function' ? getActiveStorage() : null) || { setItem: (k, v) => { if (typeof localStorage !== 'undefined') localStorage.setItem(k, v); } };
            storage.setItem(FINAXIS_AUDIT_KEY, JSON.stringify(this.auditEvents));
        } catch (e) {
            console.warn('Audit: erreur sauvegarde', e);
        }
    }

    /**
     * Enregistrer un événement d'audit (qui, quand, quoi).
     * @param {string} adminId - ID de l'administrateur ayant effectué l'action
     * @param {string} entity - Entité concernée : 'ADMINISTRATEUR' | 'SOCIETE' | 'EXERCICE' | 'ASSOCIE' | 'SESSION' | 'CONNEXION' | 'ACCES'
     * @param {string} action - 'creation' | 'modification' | 'suppression' | 'cloture' | 'modification_role' | 'ajout_societe' | 'retrait_societe' | 'login' | 'logout' | 'switch_societe' | 'switch_exercice' | 'view_open'
     * @param {*} ancienne_valeur - Résumé de l'état avant (objet léger)
     * @param {*} nouvelle_valeur - Résumé de l'état après (objet léger)
     * @param {{ societeCodeInterne?: string, societeId?: string, exerciceId?: string }} [options]
     */
    addAuditEvent(adminId, entity, action, ancienne_valeur, nouvelle_valeur, options) {
        if (!adminId || !entity || !action) return;
        const id = 'audit_' + Date.now() + '_' + Math.random().toString(36).slice(2, 11);
        const event = {
            id,
            date: new Date().toISOString(),
            adminId,
            entity,
            action,
            ancienne_valeur: ancienne_valeur != null ? ancienne_valeur : null,
            nouvelle_valeur: nouvelle_valeur != null ? nouvelle_valeur : null,
            societeCodeInterne: (options && options.societeCodeInterne) || null,
            societeId: (options && options.societeId) || null,
            exerciceId: (options && options.exerciceId) || null
        };
        this.auditEvents = this.auditEvents || [];
        this.auditEvents.push(event);
        if (this.auditEvents.length > FINAXIS_AUDIT_MAX_EVENTS) {
            this.auditEvents = this.auditEvents.slice(-FINAXIS_AUDIT_MAX_EVENTS);
        }
        this.saveAuditToStorage();
    }

    /**
     * Retourne les événements d'audit (pour affichage historique).
     * @param {{ entity?: string, adminId?: string, limit?: number }} [filter]
     */
    getAuditEvents(filter) {
        let list = Array.isArray(this.auditEvents) ? this.auditEvents.slice() : [];
        if (filter && filter.entity) list = list.filter(e => e.entity === filter.entity);
        if (filter && filter.adminId) list = list.filter(e => e.adminId === filter.adminId);
        if (filter && filter.societeId) list = list.filter(e => e.societeId === filter.societeId);
        list.sort((a, b) => new Date(b.date) - new Date(a.date));
        if (filter && filter.limit) list = list.slice(0, filter.limit);
        return list;
    }

    /** Migration : config Gestion des champs (localStorage) → stockage global (tous les comptes). */
    migrerViewFieldsConfigVersGlobal() {
        if (this.viewFieldsConfig != null && typeof this.viewFieldsConfig === 'object') return;
        try {
            const storage = (typeof getActiveStorage === 'function' ? getActiveStorage() : null) || { getItem: (k) => (typeof localStorage !== 'undefined' ? localStorage.getItem(k) : null) };
            const raw = storage.getItem(KEY_VIEW_FIELDS_CONFIG);
            if (!raw) return;
            const config = JSON.parse(raw);
            if (config && typeof config === 'object') {
                this.viewFieldsConfig = config;
                this.saveToLocalStorage();
                if (typeof logger !== 'undefined' && logger.migration) logger.migration('Migration : config Gestion des champs → tous les comptes');
                else console.log('🔄 Migration : config Gestion des champs appliquée à tous les comptes');
            }
        } catch (e) {
            if (typeof logger !== 'undefined' && logger.migration) logger.migration('Migration viewFieldsConfig:', e);
        }
    }

    /**
     * Migration : si lastView pointe vers une vue « espace privé » de la société courante,
     * la ramener vers le hub Ma société (cohérent avec l’accès ?view=maSociete depuis React).
     */
    migrerSessionLastViewVersHubMaSociete() {
        if (typeof localStorage === 'undefined') return;
        const KEY = 'finaxis_mig_lastview_hub_ma_societe_v1';
        if (localStorage.getItem(KEY) === '1') return;
        const ES = new Set([
            'maSocieteModules', 'gestionCommerciale', 'exercices', 'juridique', 'social', 'fiscal', 'donneesIncompletes',
            'associes', 'vehicules', 'fraisKilometriques', 'etablissements', 'participations', 'filiales', 'importExport',
            'export', 'importExcel', 'importsEnAttente', 'workflow', 'historique', 'calculatrice', 'comparaison',
            'sauvegarde', 'parametres', 'delaisParametres', 'assistantParametrage', 'validation', 'utilisateursMaSociete',
            'diagnostic', 'taxesImpots', 'gestionChamps', 'fieldsConfiguration', 'customTitles', 'dashboardAnalytics'
        ]);
        let fixes = 0;
        const fix = (storage) => {
            if (!storage || typeof storage.getItem !== 'function') return;
            try {
                const v = storage.getItem('lastView');
                if (v && ES.has(v)) {
                    storage.setItem('lastView', 'maSocieteModules');
                    fixes++;
                }
            } catch (_) {}
        };
        if (typeof sessionStorage !== 'undefined') fix(sessionStorage);
        fix(localStorage);
        try {
            localStorage.setItem(KEY, '1');
            if (fixes > 0 && typeof logger !== 'undefined' && logger.migration) {
                logger.migration('Migration lastView → hub Modules (espaces privé société) : ' + fixes + ' correctif(s)');
            }
        } catch (_) {}
    }

    /**
     * Complète juridique / social d’un exercice à partir d’une fiche établissement (lien SIRET),
     * uniquement si les champs cibles sont encore vides (idempotent).
     * @returns {boolean} true si au moins un champ a été renseigné
     */
    completerJuridiqueSocialDepuisFicheEtablissementPartiel(exerciceDest, etabSource, raisonDepuisLien, siret14) {
        if (!exerciceDest || !exerciceDest.juridique || !etabSource || !siret14) return false;
        const j = exerciceDest.juridique;
        const social = exerciceDest.social;
        const emptyStr = (v) => !String(v !== undefined && v !== null ? v : '').trim();
        const val = (v) => String(v !== undefined && v !== null ? v : '').trim();
        let touched = false;
        const denom = val(etabSource.denomination);
        const rs = denom || val(raisonDepuisLien) || '';
        if (emptyStr(j.raisonSociale) && rs) {
            const fmt = (typeof window !== 'undefined' && typeof window.formatRaisonSociale === 'function')
                ? window.formatRaisonSociale(rs)
                : String(rs).toUpperCase();
            j.raisonSociale = fmt;
            touched = true;
        }
        if (emptyStr(j.siret)) {
            j.siret = siret14;
            touched = true;
        }
        if (emptyStr(j.adresse) && val(etabSource.adresse)) { j.adresse = val(etabSource.adresse); touched = true; }
        if (emptyStr(j.codePostal) && val(etabSource.codePostal)) { j.codePostal = val(etabSource.codePostal); touched = true; }
        if (emptyStr(j.ville) && val(etabSource.ville)) { j.ville = val(etabSource.ville); touched = true; }
        if (emptyStr(j.objetSocial) && val(etabSource.activite)) { j.objetSocial = val(etabSource.activite); touched = true; }
        if (emptyStr(j.numeroRCS) && siret14.length >= 9) { j.numeroRCS = siret14.slice(0, 9); touched = true; }
        const fj = val(etabSource.formeJuridique || etabSource.forme);
        if (emptyStr(j.formeJuridique) && fj) { j.formeJuridique = fj; touched = true; }
        if (emptyStr(j.telephone) && val(etabSource.telephone)) { j.telephone = val(etabSource.telephone); touched = true; }
        if (emptyStr(j.email) && val(etabSource.email)) { j.email = val(etabSource.email); touched = true; }
        const ns = parseInt(etabSource.nombreSalaries, 10);
        if (social) {
            if (emptyStr(social.numeroSIRET)) { social.numeroSIRET = siret14; touched = true; }
            if (emptyStr(social.libelleNAF) && val(j.objetSocial)) { social.libelleNAF = val(j.objetSocial); touched = true; }
            if ((!Number.isFinite(social.nombreSalaries) || social.nombreSalaries === 0) && !isNaN(ns) && ns > 0) {
                social.nombreSalaries = ns;
                touched = true;
                if (emptyStr(j.gestionSalaries)) j.gestionSalaries = 'Oui';
            }
        }
        if (social && !isNaN(ns) && ns === 0 && emptyStr(j.gestionSalaries) && (touched || !emptyStr(j.objetSocial))) {
            j.gestionSalaries = 'Non';
            touched = true;
        }
        return touched;
    }

    /**
     * Trouve une fiche établissement (autre société du même compte) dont un lien pointe vers le SIRET donné.
     */
    findEtablissementSourcePourLienSiret(admin, targetSociete, siretNorm) {
        if (!admin || !targetSociete || !siretNorm) return null;
        const list = typeof admin.getSocietes === 'function' ? admin.getSocietes() : admin.societes;
        if (!Array.isArray(list)) return null;
        for (const soc of list) {
            if (!soc || soc === targetSociete) continue;
            const exs = Array.isArray(soc.exercices) ? soc.exercices : [];
            for (const ex of exs) {
                const etabs = ex && ex.juridique && Array.isArray(ex.juridique.etablissementsSecondaires)
                    ? ex.juridique.etablissementsSecondaires
                    : [];
                for (const etab of etabs) {
                    if (!etab) continue;
                    const liens = Array.isArray(etab.etablissementLiens) ? etab.etablissementLiens : [];
                    for (const lien of liens) {
                        const n = String(lien && lien.siret || '').replace(/\D/g, '');
                        if (n === siretNorm) {
                            return { etab, raisonLien: String(lien.denomination || '').trim() };
                        }
                    }
                }
            }
        }
        return null;
    }

    /**
     * Migration : sociétés créées depuis un lien établissement mais sans données juridiques recopiées —
     * complète depuis la fiche établissement source encore liée (même compte).
     */
    migrerJuridiqueDepuisFicheEtablissementLiee() {
        if (!Array.isArray(this.administrateurs)) return;
        let nbExercicesTouches = 0;
        for (const admin of this.administrateurs) {
            if (admin.createdBy) continue;
            const societes = typeof admin.getSocietes === 'function' ? admin.getSocietes() : admin.societes;
            if (!Array.isArray(societes)) continue;
            for (const targetSoc of societes) {
                if (!targetSoc) continue;
                const siretT = String(targetSoc.siret || '').replace(/\D/g, '');
                if (!/^\d{14}$/.test(siretT) || siretT === '00000000000000') continue;
                const found = this.findEtablissementSourcePourLienSiret(admin, targetSoc, siretT);
                if (!found || !found.etab) continue;
                const exercices = Array.isArray(targetSoc.exercices) ? targetSoc.exercices : [];
                let socRaisonUpdated = false;
                for (const ex of exercices) {
                    if (!ex) continue;
                    if (this.completerJuridiqueSocialDepuisFicheEtablissementPartiel(ex, found.etab, found.raisonLien, siretT)) {
                        nbExercicesTouches++;
                        socRaisonUpdated = true;
                    }
                }
                if (socRaisonUpdated && String(targetSoc.raisonSociale || '').trim() === '') {
                    const exA = typeof targetSoc.getExerciceActif === 'function' ? targetSoc.getExerciceActif() : exercices[0];
                    if (exA && exA.juridique && String(exA.juridique.raisonSociale || '').trim()) {
                        targetSoc.raisonSociale = exA.juridique.raisonSociale;
                    }
                }
            }
        }
        if (nbExercicesTouches > 0) {
            this.saveToLocalStorage();
            if (typeof logger !== 'undefined' && logger.migration) {
                logger.migration('Migration juridique depuis fiche établissement (lien SIRET) : ' + nbExercicesTouches + ' exercice(s) complété(s)');
            } else {
                console.log('🔄 Migration juridique établissement → société :', nbExercicesTouches, 'exercice(s)');
            }
        }
    }

    /** Migration : les utilisateurs Ma Société (createdBy) utilisent les sociétés de leur créateur. */
    migrerUtilisateursMaSocieteSocietePartagee() {
        if (!Array.isArray(this.administrateurs)) return;
        let nbCorriges = 0;
        for (const admin of this.administrateurs) {
            if (!admin.createdBy) continue;
            const createur = this.findAdministrateurById(admin.createdBy);
            if (!createur || !Array.isArray(createur.societes) || createur.societes.length === 0) continue;
            if (admin.societes === createur.societes) continue; // déjà corrigé (même référence)
            admin.societes = createur.societes;
            if (!admin.societeCouranteCodeInterne && createur.societeCouranteCodeInterne) {
                admin.societeCouranteCodeInterne = createur.societeCouranteCodeInterne;
            }
            nbCorriges++;
        }
        if (nbCorriges > 0) {
            this.saveToLocalStorage();
            console.log('🔄 Migration utilisateurs Ma Société :', nbCorriges, 'corrigé(s) → sociétés partagées');
        }
    }

    saveToLocalStorage() {
        try {
            // Vérifier que administrateurs est un tableau valide
            if (!Array.isArray(this.administrateurs)) {
                console.error('❌ Liste administrateurs invalide pour sauvegarde');
                this.administrateurs = [];
                return false;
            }

            // Convertir en JSON avec gestion d'erreurs (format unifié : { administrateurs, comptesEtablissement })
            let payload;
            try {
                const adminData = this.administrateurs.map(a => {
                    if (!a || typeof a.toJSON !== 'function') {
                        console.warn('⚠️ Administrateur sans méthode toJSON()');
                        return null;
                    }
                    return a.toJSON();
                }).filter(item => item !== null);
                const compteEtabData = (this.comptesEtablissement || []).map(c => c && typeof c.toJSON === 'function' ? c.toJSON() : null).filter(Boolean);
                payload = {
                    administrateurs: adminData,
                    comptesEtablissement: compteEtabData,
                    viewFieldsConfig: (this.viewFieldsConfig != null && typeof this.viewFieldsConfig === 'object') ? this.viewFieldsConfig : null
                };
            } catch (jsonError) {
                console.error('❌ Erreur sérialisation JSON:', jsonError);
                return false;
            }

            // Sauvegarder (rétrocompat: si ancien code attend un tableau, on garde aussi adminAccounts comme tableau pour lecture legacy)
            const data = payload;

            const storage = (typeof getActiveStorage === 'function' ? getActiveStorage() : null);
            if (storage && typeof storage.save === 'function') {
                const result = storage.save(KEY_ADMIN_ACCOUNTS, payload);
                if (result && result.success) {
                    // Miroir localStorage : le HUB React (getStored) retombe sur localStorage après
                    // invalidation du cache post-seed ; en mode API, storage.save ne touche pas localStorage.
                    try {
                        const serialized = JSON.stringify(payload);
                        if (serialized.length <= 4 * 1024 * 1024 && typeof localStorage !== 'undefined') {
                            localStorage.setItem(KEY_ADMIN_ACCOUNTS, serialized);
                        }
                    } catch (_) {}
                    console.log('✅ Données sauvegardées:', this.administrateurs.length, 'comptes');
                    if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('finaxis:dataSaved'));
                    return true;
                }
                if (result && result.error) {
                    console.error('❌ Erreur sauvegarde:', result.error);
                    return false;
                }
            }
            {
                // Fallback direct (localStorage)
                try {
                    // Versioning : stocker un snapshot léger de la version précédente (annulation)
                    this._appendVersionSnapshotIfEnabled();

                    const serialized = JSON.stringify(payload);
                    if (serialized.length > 4 * 1024 * 1024) {
                        console.error('❌ Données trop volumineuses pour localStorage');
                        return false;
                    }
                    if (storage && storage.setItem) storage.setItem(KEY_ADMIN_ACCOUNTS, serialized);
                    else if (typeof localStorage !== 'undefined') localStorage.setItem(KEY_ADMIN_ACCOUNTS, serialized);
                    console.log('✅ Données sauvegardées:', this.administrateurs.length, 'comptes');
                    if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('finaxis:dataSaved'));
                    return true;
                } catch (storageError) {
                    if (storageError.name === 'QuotaExceededError') {
                        console.error('❌ Quota localStorage dépassé');
                        console.warn('⚠️ Tentative de nettoyage automatique...');
                        
                        // Nettoyage automatique des données non essentielles
                        const cleaned = this.nettoyerLocalStorage();
                        
                        if (cleaned) {
                            // Réessayer la sauvegarde après nettoyage
                            try {
                                const serialized = JSON.stringify(data);
                                if (storage && storage.setItem) storage.setItem(KEY_ADMIN_ACCOUNTS, serialized); else if (typeof localStorage !== 'undefined') localStorage.setItem(KEY_ADMIN_ACCOUNTS, serialized);
                                console.log('✅ Données sauvegardées après nettoyage:', this.administrateurs.length, 'comptes');
                                if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('finaxis:dataSaved'));
                                // Afficher un message d'information à l'utilisateur
                                this.afficherMessageQuota('Espace de stockage libéré automatiquement. Vos données ont été sauvegardées.');
                                return true;
                            } catch (retryError) {
                                console.error('❌ Impossible de sauvegarder même après nettoyage');
                                this.afficherMessageQuota('Espace de stockage insuffisant. Veuillez exporter vos données ou supprimer des exercices anciens.', true);
                                return false;
                            }
                        } else {
                            this.afficherMessageQuota('Espace de stockage insuffisant. Veuillez exporter vos données ou supprimer des exercices anciens.', true);
                            return false;
                        }
                    } else {
                        console.error('❌ Erreur localStorage:', storageError);
                        return false;
                    }
                }
            }
        } catch (error) {
            console.error('❌ Erreur critique sauvegarde données:', error);
            return false;
        }
    }

    // ============================================
    // AUTHENTIFICATION
    // ============================================

    authenticate(emailOrIdentifier, password) {
        try {
            // ============================================
            // VALIDATION DES PARAMÈTRES
            // ============================================
            if (!emailOrIdentifier || typeof emailOrIdentifier !== 'string') {
                console.error('❌ Email invalide ou manquant');
                return null;
            }

            if (!password || typeof password !== 'string') {
                console.error('❌ Password invalide ou manquant');
                return null;
            }

            // Charger les données depuis localStorage si nécessaire
            if (!this.administrateurs || this.administrateurs.length === 0) {
                this.loadFromLocalStorage();
            }

            // Vérifier que administrateurs est un tableau valide
            if (!Array.isArray(this.administrateurs)) {
                console.error('❌ Liste administrateurs invalide, réinitialisation...');
                this.administrateurs = [];
                this.initializeSuperAdmin();
                this.loadFromLocalStorage();
            }

            // ============================================
            // NETTOYAGE DE L'EMAIL / IDENTIFIANT
            // ============================================
            let cleanEmail = emailOrIdentifier.trim().toLowerCase();
            
            // Validation basique (au moins 5 caractères pour un email valide)
            if (cleanEmail.length < 5) {
                console.error('❌ Email trop court');
                return null;
            }

            // ============================================
            // RECHERCHE DE L'ADMINISTRATEUR PAR EMAIL
            // ============================================
            console.log('🔐 Tentative connexion (email):', cleanEmail);
            console.log('   Comptes disponibles:', this.administrateurs.length);

            const getAdminEmail = (a) => (a.dirigeant?.email || '').trim().toLowerCase() || (a.username || '').trim().toLowerCase();

            // Recherche par email du dirigeant (prioritaire)
            let admin = this.administrateurs.find(a => {
                const adminEmail = getAdminEmail(a);
                return adminEmail && adminEmail === cleanEmail;
            });

            // Compatibilité ancienne : recherche par username si identique à l'email
            if (!admin) {
                admin = this.administrateurs.find(a => {
                    const u = (a.username || '').trim().toLowerCase();
                    return u && u === cleanEmail;
                });
            }
            
            if (!admin) {
                // Tenter connexion en tant que compte établissement (par email)
                const compteResult = this._authenticateCompteEtablissement(cleanEmail, password);
                if (compteResult && compteResult.user) return compteResult.user;
                const existing = (this.administrateurs || [])
                    .filter(a => a && getAdminEmail(a))
                    .map(a => getAdminEmail(a));
                console.log('❌ Utilisateur non trouvé (admin ni compte établissement)');
                console.log('   Email recherché:', cleanEmail);
                if (existing.length > 0) {
                    console.log('   Emails existants:', existing.slice(0, 5).join(', '));
                }
                return null;
            }

            // ============================================
            // VÉRIFICATION DES MÉTHODES
            // ============================================
            if (typeof admin.authenticate !== 'function') {
                console.error('❌ Méthode authenticate() manquante sur l\'objet admin');
                return null;
            }

            console.log('✅ Utilisateur trouvé:', getAdminEmail(admin) || admin.username);
            console.log('   Rôle:', admin.role || 'non défini');
            console.log('   Password stocké (longueur):', admin.password ? admin.password.length : 0);
            console.log('   Password fourni (longueur):', password.length);

            // ============================================
            // Comptes acceptés : tous les comptes présents peuvent se connecter
            // (vérification admin.active supprimée sur demande)
            // ============================================

            // ============================================
            // AUTHENTIFICATION (comparaison exacte)
            // ============================================
            let authResult = false;
            try {
                // Comparaison directe sans modification
                authResult = admin.authenticate(password);
                
                // Log pour debug
                if (!authResult) {
                    console.log('❌ Échec authentification');
                    console.log('   Password stocké:', admin.password);
                    console.log('   Password fourni:', password);
                    console.log('   Identiques:', admin.password === password);
                }
            } catch (authError) {
                console.error('❌ Erreur lors de l\'authentification:', authError);
                return null;
            }

            if (!authResult) {
                console.log('❌ Mot de passe incorrect');
                return null;
            }

            // ============================================
            // MISE À JOUR DE LA SESSION
            // ============================================
            // Mise à jour dernière connexion
            try {
                if (typeof admin.updateDerniereConnexion === 'function') {
                    admin.updateDerniereConnexion();
                } else {
                    admin.derniereConnexion = new Date().toISOString();
                }
                const societes = typeof admin.getSocietes === 'function' ? admin.getSocietes() : [];
                const codeSociete = (admin.societeCouranteCodeInterne && String(admin.societeCouranteCodeInterne).trim())
                    || (societes[0] && societes[0].codeInterne ? String(societes[0].codeInterne).trim() : '');
                if (codeSociete) {
                    if (typeof admin.updateDerniereConnexionParSociete === 'function') admin.updateDerniereConnexionParSociete(codeSociete);
                    else {
                        if (!admin.derniereConnexionParSociete || typeof admin.derniereConnexionParSociete !== 'object') admin.derniereConnexionParSociete = {};
                        admin.derniereConnexionParSociete[codeSociete] = new Date().toISOString();
                    }
                }
            } catch (updateError) {
                console.warn('⚠️ Erreur mise à jour dernière connexion:', updateError);
            }

            // Vérifier l'ID
            if (!admin.id) {
                console.error('❌ Admin sans ID valide');
                return null;
            }

            // Définir l'admin courant
            this.currentAdminId = admin.id;
            this.currentUserType = 'administrateur';
            this.currentCompteEtablissementId = null;

            // Sauvegarder
            try {
                this.saveToLocalStorage();
            } catch (saveError) {
                console.warn('⚠️ Erreur sauvegarde après connexion:', saveError);
            }

            console.log('✅ Connexion réussie (administrateur)');
            console.log('   👤 Utilisateur:', admin.dirigeant ? admin.dirigeant.getNomComplet() : admin.username);
            console.log('   ⭐ Rôle:', admin.role);
            
            return admin;

        } catch (error) {
            console.error('❌ Erreur critique lors de l\'authentification:', error);
            return null;
        }
    }

    /** Authentification compte établissement (par email). */
    _authenticateCompteEtablissement(cleanEmail, password) {
        if (!Array.isArray(this.comptesEtablissement)) this.comptesEtablissement = [];
        const emailNorm = (cleanEmail || '').trim().toLowerCase();
        const compte = this.comptesEtablissement.find(c => c && (
            ((c.email || '').trim().toLowerCase() === emailNorm) ||
            ((c.username || '').trim().toLowerCase() === emailNorm)
        ));
        if (!compte || !compte.active) return null;
        if (!compte.authenticate(password)) return null;
        if (typeof compte.updateDerniereConnexion === 'function') compte.updateDerniereConnexion();
        else compte.derniereConnexion = new Date().toISOString();
        this.currentAdminId = null;
        this.currentUserType = 'compteEtablissement';
        this.currentCompteEtablissementId = compte.id;
        try { this.saveToLocalStorage(); } catch (e) { console.warn('Sauvegarde après connexion compte établissement:', e); }
        console.log('✅ Connexion réussie (compte établissement):', compte.email || compte.username);
        return { user: compte };
    }

    // ============================================
    // GESTION ADMINISTRATEURS
    // ============================================

    createAdministrateur(email, password, dirigeantData, societeData = {}, role = 'user') {
        try {
            console.log('👤 Création compte administrateur...');

            // Utiliser l'email du dirigeant comme identifiant de connexion
            const loginEmail = (email || dirigeantData?.email || '').trim().toLowerCase();
            if (!loginEmail || loginEmail.length < 5) {
                return { success: false, error: 'Email invalide ou manquant' };
            }

            if (!password || typeof password !== 'string') {
                return { success: false, error: 'Password invalide ou manquant' };
            }

            if (!dirigeantData || typeof dirigeantData !== 'object') {
                return { success: false, error: 'Données dirigeant invalides ou manquantes' };
            }

            // Validation avec SecurityUtils si disponible
            if (typeof SecurityUtils !== 'undefined') {
                const emailValidation = SecurityUtils.validateEmail ? SecurityUtils.validateEmail(loginEmail) : null;
                if (emailValidation && !emailValidation.valid) {
                    return { success: false, error: emailValidation.error || 'Email invalide' };
                }
                if (emailValidation && emailValidation.value) {
                    dirigeantData.email = dirigeantData.email || emailValidation.value;
                }

                const passwordValidation = SecurityUtils.validatePassword(password);
                if (!passwordValidation.valid) {
                    return { success: false, error: passwordValidation.error };
                }
                // IMPORTANT: Le password reste inchangé, on utilise seulement la validation
                // Ne pas faire password = passwordValidation.value pour préserver les caractères spéciaux

                // Validation email si fourni
                if (dirigeantData.email) {
                    const emailValidation = SecurityUtils.validateEmail(dirigeantData.email);
                    if (!emailValidation.valid) {
                        return { success: false, error: emailValidation.error };
                    }
                    dirigeantData.email = emailValidation.value;
                }
            } else {
                // Validation basique de fallback (loginEmail déjà défini)
                // NE PAS trim() le password pour préserver les espaces en début/fin si intentionnels
                // password reste tel quel pour préserver tous les caractères

                if (loginEmail.length < 5) {
                    return { success: false, error: 'L\'email doit être valide' };
                }

                if (password.length < 8) {
                    return { success: false, error: 'Le mot de passe doit contenir au moins 8 caractères' };
                }
            }

            // Vérifier que administrateurs est un tableau valide
            if (!Array.isArray(this.administrateurs)) {
                console.warn('⚠️ Liste administrateurs invalide, réinitialisation...');
                this.administrateurs = [];
            }

            // Vérifier unicité email
            if (this.findAdministrateurByEmail(loginEmail)) {
                console.error('❌ Email déjà utilisé');
                return { success: false, error: 'Cet email est déjà utilisé par un compte existant' };
            }

            // Validation et vérification unicité SIRET si fourni (sauf societeRef = réutilisation société existante)
            if (societeData && societeData.siret && !societeData.societeRef) {
                if (typeof SecurityUtils !== 'undefined') {
                    const siretValidation = SecurityUtils.validateSIRET(societeData.siret);
                    if (!siretValidation.valid) {
                        return { success: false, error: siretValidation.error };
                    }
                    societeData.siret = siretValidation.value;
                }

                if (this.siretExiste(societeData.siret)) {
                    console.error('❌ SIRET déjà existant');
                    return { success: false, error: 'SIRET déjà utilisé' };
                }
            }

        // PREMIÈRE INSCRIPTION = SUPER-ADMINISTRATEUR
        // Si c'est le premier compte (aucun compte existant), lui donner le rôle super-admin
        let finalRole = role;
        if (this.administrateurs.length === 0) {
            finalRole = 'super-admin';
            console.log('🌟 PREMIER COMPTE → Rôle Super-Administrateur attribué automatiquement');
            console.log('   → Accès total : Tous les comptes, Gestion des utilisateurs, Gestion des champs');
        } else {
            console.log('👤 Nouveau compte → Rôle Utilisateur standard');
            console.log('   → Accès limité : Espace personnel uniquement');
        }

            // Créer dirigeant avec validation
            let dirigeant;
            try {
                dirigeant = new Dirigeant(
                    dirigeantData.titre || '',
                    dirigeantData.nom || '',
                    dirigeantData.prenom || '',
                    dirigeantData.email || '',
                    dirigeantData.telephone || '',
                    dirigeantData.adresse || '',
                    dirigeantData.codePostal || '',
                    dirigeantData.ville || '',
                    dirigeantData.estAssocie
                );

                // Validation des champs obligatoires
                if (!dirigeant.nom || !dirigeant.prenom) {
                    return { success: false, error: 'Le nom et prénom du dirigeant sont obligatoires' };
                }
            } catch (dirigeantError) {
                console.error('❌ Erreur création dirigeant:', dirigeantError);
                return { success: false, error: 'Erreur lors de la création du dirigeant: ' + dirigeantError.message };
            }

            // Créer administrateur : username stocke l'email pour la connexion
            let admin;
            try {
                admin = new Administrateur(loginEmail, password, dirigeant, finalRole);
                
                if (!admin || !admin.id) {
                    throw new Error('Échec création administrateur - ID manquant');
                }
            } catch (adminError) {
                console.error('❌ Erreur création administrateur:', adminError);
                return { success: false, error: 'Erreur lors de la création de l\'administrateur: ' + adminError.message };
            }

            // Créer société ou réutiliser référence existante (ex. utilisateurs Ma Société partagent la même société)
            if (societeData && societeData.societeRef) {
                const ref = societeData.societeRef;
                if (!Array.isArray(admin.societes)) admin.societes = [];
                if (!admin.societes.some(s => s && s.codeInterne === ref.codeInterne)) admin.societes.push(ref);
                admin.societeCouranteCodeInterne = ref.codeInterne || null;
            } else if (societeData && societeData.raisonSociale) {
                try {
                    const societe = new Societe(
                        societeData.raisonSociale || '',
                        societeData.siret || '',
                        societeData.codeInterne || ''
                    );
                    
                    // Sauvegarder les paramètres de l'assistant si fournis
                    if (societeData.parametres && typeof societeData.parametres === 'object') {
                        societe.parametres = {
                            gestionSalaries: societeData.parametres.gestionSalaries || 'Non',
                            etablissementsSecondaires: societeData.parametres.etablissementsSecondaires || 'Non',
                            filialesParticipations: societeData.parametres.filialesParticipations || 'Non'
                        };
                        console.log('⚙️ Paramètres de l\'assistant sauvegardés:', societe.parametres);
                    }
                    
                    // Créer exercice par défaut si fourni
                    if (societeData.exercice && typeof societeData.exercice === 'object') {
                        try {
                            const exercice = new Exercice(
                                societeData.exercice.dateDebut || '',
                                societeData.exercice.dateFin || ''
                            );

                            // Pré-remplir les données de base
                            if (exercice.juridique) {
                                exercice.juridique.raisonSociale = formatRaisonSociale(societeData.raisonSociale);
                                exercice.juridique.siret = societeData.siret;
                            }

                            if (typeof societe.ajouterExercice === 'function') {
                                societe.ajouterExercice(exercice);
                            }
                        } catch (exerciceError) {
                            console.warn('⚠️ Erreur création exercice:', exerciceError);
                            // Ne pas bloquer la création du compte pour cette erreur
                        }
                    }

                    if (!Array.isArray(admin.societes)) admin.societes = [];
                    admin.societes.push(societe);
                    admin.societeCouranteCodeInterne = societe.codeInterne || null;
                } catch (societeError) {
                    console.warn('⚠️ Erreur création société:', societeError);
                    // Ne pas bloquer la création du compte si la société échoue
                }
            }

            // Ajouter à la liste
            try {
                this.administrateurs.push(admin);
            } catch (pushError) {
                console.error('❌ Erreur ajout administrateur à la liste:', pushError);
                return { success: false, error: 'Erreur lors de l\'ajout à la liste: ' + pushError.message };
            }

            const authorId = this.getCurrentAdministrateur ? this.getCurrentAdministrateur()?.id : null;
            this.addAuditEvent(authorId || admin.id, 'ADMINISTRATEUR', 'creation', null, { username: admin.username, role: finalRole });
            
            // Sauvegarder avec gestion d'erreurs
            const saveResult = this.saveToLocalStorage();
            if (!saveResult) {
                console.warn('⚠️ Erreur sauvegarde après création compte');
                // Retirer de la liste si la sauvegarde échoue
                const index = this.administrateurs.indexOf(admin);
                if (index > -1) {
                    this.administrateurs.splice(index, 1);
                }
                return { success: false, error: 'Erreur lors de la sauvegarde. Le compte n\'a pas été créé.' };
            }

            console.log('✅ Compte créé avec succès');
            return { success: true, admin };

        } catch (error) {
            console.error('❌ Erreur critique lors de la création du compte:', error);
            return { 
                success: false, 
                error: 'Erreur inattendue lors de la création du compte: ' + (error.message || 'Erreur inconnue')
            };
        }
    }

    findAdministrateurByUsername(username) {
        return this.administrateurs.find(a => a.username === username);
    }

    findAdministrateurByEmail(email) {
        if (!email || typeof email !== 'string') return undefined;
        const emailNorm = email.trim().toLowerCase();
        return this.administrateurs.find(a => {
            const adminEmail = (a.dirigeant?.email || '').trim().toLowerCase() || (a.username || '').trim().toLowerCase();
            return adminEmail === emailNorm;
        });
    }

    findAdministrateurById(id) {
        return this.administrateurs.find(a => a.id === id);
    }

    findCompteEtablissementByUsername(username) {
        return (this.comptesEtablissement || []).find(c => c && c.username === username);
    }

    findCompteEtablissementByEmail(email) {
        if (!email || typeof email !== 'string') return undefined;
        const emailNorm = email.trim().toLowerCase();
        return (this.comptesEtablissement || []).find(c => c && (
            ((c.email || '').trim().toLowerCase() === emailNorm) ||
            ((c.username || '').trim().toLowerCase() === emailNorm)
        ));
    }

    getCurrentCompteEtablissement() {
        if (!this.currentCompteEtablissementId) {
            const userType = localStorage.getItem('currentUserType');
            if (userType === 'compteEtablissement') {
                this.currentUserType = 'compteEtablissement';
                const cid = localStorage.getItem('currentCompteEtablissementId');
                if (cid) this.currentCompteEtablissementId = cid;
            }
        }
        if (this.currentUserType !== 'compteEtablissement' || !this.currentCompteEtablissementId) return null;
        return (this.comptesEtablissement || []).find(c => c && c.id === this.currentCompteEtablissementId) || null;
    }

    /** Retourne la société dont le codeInterne est donné (parmi toutes les sociétés de tous les admins). */
    getSocieteByCodeInterne(societeCodeInterne) {
        if (!societeCodeInterne) return null;
        for (const admin of this.administrateurs || []) {
            const list = admin.getSocietes ? admin.getSocietes() : (admin.societes || []);
            const s = list.find(soc => soc && soc.codeInterne === societeCodeInterne);
            if (s) return s;
        }
        return null;
    }

    /** Retourne la société dont l'id est donné (parmi toutes les sociétés de tous les admins). */
    getSocieteById(societeId) {
        if (!societeId) return null;
        for (const admin of this.administrateurs || []) {
            const list = admin.getSocietes ? admin.getSocietes() : (admin.societes || []);
            const s = list.find(soc => soc && soc.id === societeId);
            if (s) return s;
        }
        return null;
    }

    /**
     * Détecte si un SIRET (14 chiffres normalisés) est déjà utilisé par une société (tous comptes administrateurs).
     * @param {string} siret - SIRET brut ou normalisé
     * @param {string|null} [excludeCodeInterne] - ignorer cette société (ex. édition de la même fiche)
     * @returns {null | { siret: string, raisonSociale: string, codeInterne: string, administrateurUsername: string }}
     */
    getConflitSiretGlobal(siret, excludeCodeInterne) {
        const digits = normaliserSiretPourUnicite(siret);
        if (!digits || digits.length !== 14 || digits === '00000000000000') return null;
        const exclude = excludeCodeInterne != null ? String(excludeCodeInterne).trim() : '';
        for (const admin of this.administrateurs || []) {
            if (!admin) continue;
            // Liste possédée uniquement (évite de compter deux fois les sociétés du créateur vues par les comptes « Ma société »).
            const list = Array.isArray(admin.societes) ? admin.societes : [];
            for (const soc of list) {
                if (!soc) continue;
                const code = String(soc.codeInterne || '').trim();
                if (exclude && code === exclude) continue;
                if (normaliserSiretPourUnicite(soc.siret) === digits) {
                    return {
                        siret: digits,
                        raisonSociale: (soc.raisonSociale && String(soc.raisonSociale).trim()) || '—',
                        codeInterne: code,
                        administrateurUsername: (admin.username && String(admin.username).trim()) || '—'
                    };
                }
            }
        }
        return null;
    }

    /**
     * Contexte courant pour toutes les vues : société, exercice, établissement (si compte établissement).
     * À utiliser partout pour filtrer les données affichées.
     */
    getContexteCourant() {
        if (this.currentUserType === 'compteEtablissement') {
            const compte = this.getCurrentCompteEtablissement();
            if (!compte) return { societe: null, exercice: null, etablissement: null, isCompteEtablissement: true };
            const societe = this.getSocieteByCodeInterne(compte.societeCodeInterne);
            const exercice = societe && compte.exerciceId
                ? (societe.exercices || []).find(ex => ex && ex.id === compte.exerciceId)
                : (societe ? societe.getExerciceActif && societe.getExerciceActif() : null);
            const etablissement = exercice && exercice.juridique && Array.isArray(exercice.juridique.etablissementsSecondaires)
                ? (exercice.juridique.etablissementsSecondaires || []).find(e => e && e.codeInterne === compte.etablissementCodeInterne)
                : null;
            return { societe, exercice, etablissement, isCompteEtablissement: true };
        }
        const admin = this.getCurrentAdministrateur();
        if (admin && typeof window !== 'undefined' && typeof window.applySessionSocieteToAdmin === 'function') {
            window.applySessionSocieteToAdmin(admin);
        }
        if (!admin) return { societe: null, exercice: null, etablissement: null, isCompteEtablissement: false };
        const soc = admin.getSocieteCourante ? admin.getSocieteCourante() : null;
        const ex = soc ? (soc.getExerciceActif ? soc.getExerciceActif() : null) : null;
        return { societe: soc, exercice: ex, etablissement: null, isCompteEtablissement: false };
    }

    /**
     * Créer un compte établissement (personne rattachée à un établissement, espace personnel).
     * Premier param : email (identifiant de connexion). Cinquième param : email de contact (souvent identique).
     */
    createCompteEtablissement(loginEmailOrUsername, password, nom, prenom, emailContact, etablissementCodeInterne, societeCodeInterne, exerciceId) {
        const loginEmail = (loginEmailOrUsername || emailContact || '').trim().toLowerCase();
        if (!loginEmail || !password) return { success: false, error: 'Email et mot de passe requis' };
        if (this.findCompteEtablissementByEmail(loginEmail)) return { success: false, error: 'Cet email est déjà utilisé par un compte établissement' };
        const compte = new CompteEtablissement(loginEmail, password, nom, prenom, emailContact || loginEmail, etablissementCodeInterne, societeCodeInterne, exerciceId);
        this.comptesEtablissement = this.comptesEtablissement || [];
        this.comptesEtablissement.push(compte);
        this.saveToLocalStorage();
        return { success: true, compte };
    }

    getCurrentAdministrateur() {
        const storage = (typeof getActiveStorage === 'function' ? getActiveStorage() : null) || { getItem: (k) => (typeof localStorage !== 'undefined' ? localStorage.getItem(k) : null) };
        const keyUserType = (typeof STORAGE_KEYS !== 'undefined' && STORAGE_KEYS.CURRENT_USER_TYPE) ? STORAGE_KEYS.CURRENT_USER_TYPE : 'currentUserType';
        const keyCompteEtabId = (typeof STORAGE_KEYS !== 'undefined' && STORAGE_KEYS.CURRENT_COMPTE_ETABLISSEMENT_ID) ? STORAGE_KEYS.CURRENT_COMPTE_ETABLISSEMENT_ID : 'currentCompteEtablissementId';
        if (!this.currentAdminId && this.currentUserType !== 'compteEtablissement') {
            const userType = storage.getItem(keyUserType);
            if (userType === 'compteEtablissement') {
                this.currentUserType = 'compteEtablissement';
                const cid = storage.getItem(keyCompteEtabId);
                if (cid) this.currentCompteEtablissementId = cid;
                return null;
            }
            let id = storage.getItem(KEY_CURRENT_USER_ID);
            if (id && typeof id === 'string' && id.startsWith('"')) {
                try { id = JSON.parse(id); } catch (_) {}
            }
            if (id) {
                this.currentAdminId = id;
                this.currentUserType = 'administrateur';
                this.currentCompteEtablissementId = null;
            }
        }
        return this.findAdministrateurById(this.currentAdminId);
    }

    getAllAdministrateurs() {
        return this.administrateurs;
    }

    deleteAdministrateur(adminId) {
        console.log('🗑️ Suppression administrateur...', adminId);
        
        const index = this.administrateurs.findIndex(a => a.id === adminId);
        if (index === -1) {
            console.error('❌ Administrateur non trouvé');
            return { success: false, error: 'Administrateur non trouvé' };
        }

        const admin = this.administrateurs[index];

        // Ne pas supprimer le super-admin
        if (admin && admin.isSuperAdmin && admin.isSuperAdmin()) {
            console.error('❌ Impossible de supprimer le super-administrateur');
            return { success: false, error: 'Impossible de supprimer le super-administrateur' };
        }

        const authorId = this.getCurrentAdministrateur ? this.getCurrentAdministrateur()?.id : null;
        this.addAuditEvent(authorId || adminId, 'ADMINISTRATEUR', 'suppression', { username: admin.username, role: admin.role }, null);

        this.administrateurs.splice(index, 1);
        this.saveToLocalStorage();
        
        console.log('✅ Administrateur supprimé');
        return { success: true };
    }

    changeUserRole(adminId, newRole) {
        console.log('🔄 Changement de rôle...', adminId, newRole);
        
        const admin = this.findAdministrateurById(adminId);
        if (!admin) {
            console.error('❌ Administrateur non trouvé');
            return { success: false, error: 'Administrateur non trouvé' };
        }

        // Empêcher le changement de rôle du super-admin
        if (admin.isSuperAdmin()) {
            console.error('❌ Impossible de modifier le rôle du super-admin');
            return { success: false, error: 'Impossible de modifier le rôle du super-admin' };
        }

        const authorId = this.getCurrentAdministrateur ? this.getCurrentAdministrateur()?.id : null;
        this.addAuditEvent(authorId || adminId, 'ADMINISTRATEUR', 'modification_role', admin.role, newRole);

        admin.role = newRole;
        this.saveToLocalStorage();
        
        console.log('✅ Rôle changé');
        return { success: true };
    }

    /**
     * Basculer la session sur un autre administrateur.
     * @param {string} adminId
     * @param {{ societeCodeInterne?: string|null }} [opts] — Si renseigné, définit la société courante (espace « Ma société ») pour ce compte.
     */
    switchToUser(adminId, opts) {
        opts = opts || {};
        console.log('🔄 Changement d\'utilisateur...', adminId);
        
        const admin = this.findAdministrateurById(adminId);
        if (!admin) {
            console.error('❌ Administrateur non trouvé');
            return { success: false, error: 'Administrateur non trouvé' };
        }

        // Considérer ce switch comme une déconnexion de la session admin courante.
        const previousAdmin = this.currentAdminId ? this.findAdministrateurById(this.currentAdminId) : null;
        if (previousAdmin && previousAdmin.id !== adminId) {
            try {
                if (typeof previousAdmin.updateDerniereDeconnexion === 'function') previousAdmin.updateDerniereDeconnexion();
                else previousAdmin.derniereDeconnexion = new Date().toISOString();
                const prevCode = previousAdmin.societeCouranteCodeInterne ? String(previousAdmin.societeCouranteCodeInterne).trim() : '';
                if (prevCode) {
                    if (typeof previousAdmin.updateDerniereDeconnexionParSociete === 'function') previousAdmin.updateDerniereDeconnexionParSociete(prevCode);
                    else {
                        if (!previousAdmin.derniereDeconnexionParSociete || typeof previousAdmin.derniereDeconnexionParSociete !== 'object') previousAdmin.derniereDeconnexionParSociete = {};
                        previousAdmin.derniereDeconnexionParSociete[prevCode] = new Date().toISOString();
                    }
                }
            } catch (e) {
                console.warn('⚠️ Erreur mise à jour déconnexion précédent admin (switchToUser):', e);
            }
        }

        // Mettre à jour la session (comme authenticate : toujours session « administrateur »)
        this.currentAdminId = adminId;
        this.currentUserType = 'administrateur';
        this.currentCompteEtablissementId = null;
        const storage = (typeof getActiveStorage === 'function' ? getActiveStorage() : null);
        const keyUser = (typeof STORAGE_KEYS !== 'undefined' && STORAGE_KEYS.CURRENT_USER) ? STORAGE_KEYS.CURRENT_USER : 'currentUser';
        const keyUserType = (typeof STORAGE_KEYS !== 'undefined' && STORAGE_KEYS.CURRENT_USER_TYPE) ? STORAGE_KEYS.CURRENT_USER_TYPE : 'currentUserType';
        const keyCompteEtabId = (typeof STORAGE_KEYS !== 'undefined' && STORAGE_KEYS.CURRENT_COMPTE_ETABLISSEMENT_ID) ? STORAGE_KEYS.CURRENT_COMPTE_ETABLISSEMENT_ID : 'currentCompteEtablissementId';
        if (storage && storage.setItem) {
            storage.setItem(KEY_CURRENT_USER_ID, adminId);
            storage.setItem(keyUser, admin.dirigeant.getNomComplet());
            storage.setItem(keyUserType, 'administrateur');
            try { storage.removeItem(keyCompteEtabId); } catch (_) {}
        } else if (typeof localStorage !== 'undefined') {
            localStorage.setItem(KEY_CURRENT_USER_ID, adminId);
            localStorage.setItem(keyUser, admin.dirigeant.getNomComplet());
            localStorage.setItem(keyUserType, 'administrateur');
            try { localStorage.removeItem(keyCompteEtabId); } catch (_) {}
        }
        // Ne pas mettre à jour derniereConnexion ni derniereConnexionParSociete ici :
        // switchToUser est un accès admin (hub), pas une vraie connexion utilisateur.
        // Seul authenticate() met à jour ces dates.

        const societes = typeof admin.getSocietes === 'function' ? admin.getSocietes() : [];
        const codeOpt = opts.societeCodeInterne && String(opts.societeCodeInterne).trim();
        if (typeof admin.setSocieteCourante === 'function') {
            if (codeOpt) {
                admin.setSocieteCourante(codeOpt);
            } else if (societes.length > 0) {
                const cur = String(admin.societeCouranteCodeInterne || '').trim();
                const curN = cur.toLowerCase();
                const couranteOk = cur && societes.some(s => s && String(s.codeInterne || '').trim().toLowerCase() === curN);
                if (!couranteOk) {
                    admin.setSocieteCourante(societes[0].codeInterne);
                }
            }
        }

        this.saveToLocalStorage();
        
        console.log('✅ Changement utilisateur réussi');
        return { success: true, admin };
    }

    initializeSuperAdmin() {
        if (typeof logger !== 'undefined') {
            logger.auth('Vérification administrateur principal...');
        } else {
            console.log('🔐 Vérification administrateur principal...');
        }
        
        // Ne plus créer automatiquement de super-admin
        if (this.administrateurs.length === 0) {
            return { success: true, exists: false, created: false };
        }
        
        // Vérifier s'il existe au moins un super-administrateur
        const superAdmin = this.administrateurs.find(a => a.isSuperAdmin());
        if (superAdmin) {
            if (typeof logger !== 'undefined') {
                logger.auth(`Un Super-Administrateur existe déjà`);
                if (logger.currentLevel >= logger.levels.DEBUG) {
                    console.log('   👤 Username:', superAdmin.username);
                    console.log('   ⭐ Rôle:', superAdmin.role);
                    console.log('   🆔 ID:', superAdmin.id);
                }
            } else {
                console.log('✅ Un Super-Administrateur existe déjà');
                console.log('   👤 Username:', superAdmin.username);
                console.log('   ⭐ Rôle:', superAdmin.role);
                console.log('   🆔 ID:', superAdmin.id);
            }
            
            // Vérifier que le mot de passe Super-Admin par défaut est correct (legacy)
            const superAdminEmail = (superAdmin.dirigeant?.email || superAdmin.username || '').trim().toLowerCase();
            if ((superAdmin.username === 'superadmin' || superAdminEmail === 'superadmin@demba.com') && superAdmin.password !== 'SuperAdmin2024!') {
                console.warn('⚠️ Mot de passe Super-Admin incorrect, correction...');
                superAdmin.password = 'SuperAdmin2024!';
                superAdmin.role = 'super-admin';
                this.saveToLocalStorage();
                console.log('✅ Mot de passe corrigé');
            }
            
            return { success: true, exists: true, admin: superAdmin };
        }
        
        // Vérifier s'il existe au moins un administrateur
        const hasAdmin = this.administrateurs.some(a => a.isAdmin());
        if (hasAdmin) {
            console.log('✅ Au moins un administrateur existe déjà');
            return { success: true, exists: true };
        }
        
        // Si aucun admin n'existe mais qu'il y a des comptes, promouvoir le premier
        console.log('⚠️ Aucun administrateur détecté - Promotion du premier compte');
        this.administrateurs[0].role = 'super-admin';
        this.saveToLocalStorage();
        
        console.log('✅ Premier compte promu Super-Administrateur:', this.administrateurs[0].username);
        return { success: true, exists: false, admin: this.administrateurs[0] };
    }

    // ============================================
    // GESTION EXERCICES
    // ============================================

    creerExercice(adminId, dateDebut, dateFin) {
        console.log('📊 Création exercice...');

        const admin = this.findAdministrateurById(adminId);
        if (!admin) {
            console.error('❌ Administrateur non trouvé');
            return { success: false, error: 'Administrateur non trouvé' };
        }

        if (!admin.societe) {
            console.error('❌ Aucune société associée');
            return { success: false, error: 'Pas de création d\'exercice si pas de société. Veuillez d\'abord créer une société.' };
        }

        // Vérifier si c'est le premier exercice - si oui, forcer l'année civile (1er janvier - 31 décembre)
        const exercicesExistants = admin.societe.getTousLesExercices();
        const estPremierExercice = exercicesExistants.length === 0;
        
        if (estPremierExercice) {
            // Pour le premier exercice, toujours utiliser l'année civile de l'année courante
            const anneeCourante = new Date().getFullYear();
            dateDebut = `${anneeCourante}-01-01`;
            dateFin = `${anneeCourante}-12-31`;
            console.log(`📅 Premier exercice - Forçage année civile: ${dateDebut} → ${dateFin}`);
        } else {
            // Interdire le chevauchement : vérifier qu'aucun exercice existant ne chevauche cette période
            const debut = new Date(dateDebut);
            const fin = new Date(dateFin);
            const chevauche = exercicesExistants.some(ex => {
                const exDebut = new Date(ex.dateDebut);
                const exFin = new Date(ex.dateFin);
                return (debut <= exFin && fin >= exDebut);
            });
            if (chevauche) {
                const exChevauchant = exercicesExistants.find(ex => {
                    const exDebut = new Date(ex.dateDebut);
                    const exFin = new Date(ex.dateFin);
                    return (debut <= exFin && fin >= exDebut);
                });
                const code = exChevauchant ? (exChevauchant.codeExercice || exChevauchant.id) : '';
                console.warn('❌ Création refusée : chevauchement avec un exercice existant');
                return { success: false, error: `Création interdite : cette période chevauche l'exercice ${code}. Choisissez des dates sans chevauchement.` };
            }
        }

        // Créer exercice
        const exercice = new Exercice(dateDebut, dateFin);

        // Copier les infos de base du dernier exercice si existant
        const exercices = admin.societe.getTousLesExercices();
        if (exercices.length > 0) {
            const dernierExercice = exercices[exercices.length - 1];
            exercice.juridique.raisonSociale = dernierExercice.juridique.raisonSociale;
            exercice.juridique.siret = dernierExercice.juridique.siret;
            exercice.juridique.formeJuridique = dernierExercice.juridique.formeJuridique;
        } else {
            const soc = admin.societe;
            const fj = String(soc.formeJuridique || '').trim();
            if (fj) exercice.juridique.formeJuridique = fj;
        }

        // Ajouter à la société
        admin.societe.ajouterExercice(exercice);

        const authorId = this.getCurrentAdministrateur ? this.getCurrentAdministrateur()?.id : null;
        this.addAuditEvent(authorId || adminId, 'EXERCICE', 'creation', null,
            { codeExercice: exercice.codeExercice, dateDebut, dateFin },
            { societeCodeInterne: admin.societe ? admin.societe.codeInterne : null, societeId: admin.societe ? admin.societe.id : null });

        // Sauvegarder
        this.saveToLocalStorage();

        console.log('✅ Exercice créé:', exercice.codeExercice);
        return { success: true, exercice };
    }

    changerExerciceActif(adminId, exerciceId) {
        console.log('🔄 Changement exercice actif...');

        const admin = this.findAdministrateurById(adminId);
        if (!admin || !admin.societe) {
            return { success: false, error: 'Société non trouvée' };
        }

        if (admin.societe.setExerciceActif(exerciceId)) {
            this.saveToLocalStorage();
            console.log('✅ Exercice actif changé');
            return { success: true };
        }

        return { success: false, error: 'Exercice non trouvé' };
    }

    cloturerExercice(adminId, exerciceId) {
        console.log('🔒 Clôture exercice...');

        const admin = this.findAdministrateurById(adminId);
        if (!admin || !admin.societe) {
            return { success: false, error: 'Société non trouvée' };
        }

        if (admin.societe.cloturerExercice(exerciceId)) {
            this.addAuditEvent(adminId, 'EXERCICE', 'cloture', null, exerciceId,
                { societeCodeInterne: admin.societe ? admin.societe.codeInterne : null, societeId: admin.societe ? admin.societe.id : null });
            this.saveToLocalStorage();
            console.log('✅ Exercice clôturé');
            return { success: true };
        }

        return { success: false, error: 'Exercice non trouvé' };
    }

    supprimerExercice(adminId, exerciceId) {
        console.log('🗑️ Suppression exercice...');

        const admin = this.findAdministrateurById(adminId);
        if (!admin || !admin.societe) {
            return { success: false, error: 'Société non trouvée' };
        }

        const nb = admin.societe.getTousLesExercices().length;
        if (nb <= 1) {
            return { success: false, error: 'Impossible de supprimer le dernier exercice. Il doit rester au moins un exercice comptable.' };
        }

        if (admin.societe.supprimerExercice(exerciceId)) {
            this.addAuditEvent(adminId, 'EXERCICE', 'suppression', { exerciceId }, null,
                { societeCodeInterne: admin.societe ? admin.societe.codeInterne : null });
            this.saveToLocalStorage();
            console.log('✅ Exercice supprimé');
            return { success: true };
        }

        return { success: false, error: 'Exercice non trouvé' };
    }

    // ============================================
    // GESTION SOCIÉTÉ
    // ============================================

    updateSociete(adminId, societeData) {
        console.log('💾 Mise à jour société...');

        const admin = this.findAdministrateurById(adminId);
        if (!admin) {
            console.error('❌ Administrateur non trouvé');
            return { success: false, error: 'Administrateur non trouvé' };
        }

        if (!admin.societe) {
            console.error('❌ Aucune société associée');
            return { success: false, error: 'Aucune société associée' };
        }

        const exercice = admin.societe.getExerciceActif();
        if (!exercice) {
            console.error('❌ Aucun exercice actif');
            return { success: false, error: 'Aucun exercice actif' };
        }

        // Mise à jour données juridiques
        if (societeData.juridique) {
            Object.assign(exercice.juridique, societeData.juridique);
        }

        // Mise à jour données sociales
        if (societeData.social) {
            Object.assign(exercice.social, societeData.social);
        }

        // Mise à jour données fiscales
        if (societeData.fiscal) {
            Object.assign(exercice.fiscal, societeData.fiscal);
        }

        const sections = Object.keys(societeData).filter(k => societeData[k] && typeof societeData[k] === 'object');
        this.addAuditEvent(adminId, 'SOCIETE', 'modification', null, { sections },
            { societeCodeInterne: admin.societe ? admin.societe.codeInterne : null, societeId: admin.societe ? admin.societe.id : null, exerciceId: exercice ? exercice.codeExercice : null });

        // Sauvegarder
        this.saveToLocalStorage();

        console.log('✅ Société mise à jour');
        return { success: true };
    }

    // ============================================
    // UTILITAIRES
    // ============================================

    /** Vérifie si un SIRET existe déjà dans une des sociétés gérées par un administrateur (multi-sociétés). */
    siretExiste(siret) {
        const norm = (s) => (s || '').replace(/\D/g, '');
        const siretNorm = norm(siret);
        if (!siretNorm || siretNorm.length !== 14) return false;
        return this.administrateurs.some(admin => {
            const societes = admin.getSocietes ? admin.getSocietes() : (Array.isArray(admin.societes) ? admin.societes : []);
            return societes.some(s => s && norm(s.siret) === siretNorm);
        });
    }

    getSocieteData(adminId) {
        const admin = this.findAdministrateurById(adminId);
        if (!admin || !admin.societe) return null;

        const exercice = admin.societe.getExerciceActif();
        if (!exercice) return null;

        return {
            juridique: exercice.juridique,
            social: exercice.social,
            fiscal: exercice.fiscal,
            exercice: exercice
        };
    }

    exportData(adminId) {
        const admin = this.findAdministrateurById(adminId);
        if (!admin) return null;
        return admin.toJSON();
    }

    // ============================================
    // DEBUG / STATS
    // ============================================

    getStats() {
        const totalComptes = this.administrateurs.length;
        const comptesAvecSociete = this.administrateurs.filter(a => (a.getSocieteCourante ? a.getSocieteCourante() : a.societe)).length;
        const totalExercices = this.administrateurs.reduce((sum, a) => {
            const societes = a.getSocietes ? a.getSocietes() : (Array.isArray(a.societes) ? a.societes : []);
            return sum + societes.reduce((s2, soc) => s2 + (soc && soc.exercices ? soc.exercices.length : 0), 0);
        }, 0);

        return {
            totalComptes,
            comptesAvecSociete,
            totalExercices,
            tauxCompletion: totalComptes > 0 ? (comptesAvecSociete / totalComptes * 100).toFixed(1) : 0
        };
    }

    /**
     * Supprimer toutes les données.
     * @param {boolean} [skipConfirmation=false] - Si true, ne pas afficher de confirm (déjà fait en amont, ex. triple confirmation).
     */
    clearAll(skipConfirmation = false) {
        const self = this;
        if (!skipConfirmation) {
            return (typeof showModalConfirm === 'function' ? showModalConfirm('⚠️ ATTENTION : Supprimer toutes les données ?', 'Confirmation') : Promise.resolve(confirm('⚠️ ATTENTION : Supprimer toutes les données ?'))).then(function(ok) {
                if (!ok) return false;
                self.administrateurs = [];
                self.comptesEtablissement = [];
                self.auditEvents = [];
                self.currentAdminId = null;
                self.currentUserType = null;
                self.currentCompteEtablissementId = null;
                const storage = (typeof getActiveStorage === 'function' ? getActiveStorage() : null);
                const keyUser = (typeof STORAGE_KEYS !== 'undefined' && STORAGE_KEYS.CURRENT_USER) ? STORAGE_KEYS.CURRENT_USER : 'currentUser';
                if (storage && storage.removeItem) {
                    storage.removeItem(KEY_ADMIN_ACCOUNTS);
                    storage.removeItem(FINAXIS_AUDIT_KEY);
                    storage.removeItem(KEY_CURRENT_USER_ID);
                    storage.removeItem(keyUser);
                }
                if (typeof localStorage !== 'undefined') {
                    localStorage.removeItem(KEY_ADMIN_ACCOUNTS);
                    localStorage.removeItem(FINAXIS_AUDIT_KEY);
                    localStorage.removeItem('isLoggedIn');
                    localStorage.removeItem(KEY_CURRENT_USER_ID);
                    localStorage.removeItem(keyUser);
                }
                console.log('🗑️ Toutes les données supprimées');
                return true;
            });
        }
        this.administrateurs = [];
        this.comptesEtablissement = [];
        this.auditEvents = [];
        this.currentAdminId = null;
        this.currentUserType = null;
        this.currentCompteEtablissementId = null;
        const storage = (typeof getActiveStorage === 'function' ? getActiveStorage() : null);
        const keyUser = (typeof STORAGE_KEYS !== 'undefined' && STORAGE_KEYS.CURRENT_USER) ? STORAGE_KEYS.CURRENT_USER : 'currentUser';
        if (storage && storage.removeItem) {
            storage.removeItem(KEY_ADMIN_ACCOUNTS);
            storage.removeItem(FINAXIS_AUDIT_KEY);
            storage.removeItem(KEY_CURRENT_USER_ID);
            storage.removeItem(keyUser);
        }
        if (typeof localStorage !== 'undefined') {
            localStorage.removeItem(KEY_ADMIN_ACCOUNTS);
            localStorage.removeItem(FINAXIS_AUDIT_KEY);
            localStorage.removeItem('isLoggedIn');
            localStorage.removeItem(KEY_CURRENT_USER_ID);
            localStorage.removeItem(keyUser);
        }
        console.log('🗑️ Toutes les données supprimées');
        return true;
    }

    /**
     * Nettoyer le localStorage pour libérer de l'espace
     * Supprime les données non essentielles (notifications, rappels, historique, etc.)
     */
    nettoyerLocalStorage() {
        try {
            console.log('🧹 Nettoyage localStorage en cours...');
            let espaceLibere = 0;
            
            // Liste des clés non essentielles à nettoyer
            const clesANettoyer = [
                'notifications',
                'calendarReminders',
                'history',
                'searchHistory',
                'backup_',
                'migration_',
                'assistantParametrage_',
                'wizard_',
                'temp_',
                'cache_'
            ];
            
            // Nettoyer les notifications (garder seulement les 50 plus récentes)
            if (localStorage.getItem('notifications')) {
                try {
                    const notifications = JSON.parse(localStorage.getItem('notifications') || '[]');
                    if (Array.isArray(notifications) && notifications.length > 50) {
                        const tailleAvant = localStorage.getItem('notifications').length;
                        const notificationsNettoyees = notifications
                            .sort((a, b) => new Date(b.timestamp || b.date || 0) - new Date(a.timestamp || a.date || 0))
                            .slice(0, 50);
                        localStorage.setItem('notifications', JSON.stringify(notificationsNettoyees));
                        espaceLibere += tailleAvant - localStorage.getItem('notifications').length;
                        console.log('   ✓ Notifications nettoyées (50 dernières conservées)');
                    }
                } catch (e) {
                    // Supprimer si erreur de parsing
                    localStorage.removeItem('notifications');
                    espaceLibere += localStorage.getItem('notifications')?.length || 0;
                }
            }
            
            // Nettoyer les rappels (garder seulement les 30 prochains jours)
            if (localStorage.getItem('calendarReminders')) {
                try {
                    const reminders = JSON.parse(localStorage.getItem('calendarReminders') || '[]');
                    if (Array.isArray(reminders) && reminders.length > 20) {
                        const tailleAvant = localStorage.getItem('calendarReminders').length;
                        const dateLimite = new Date();
                        dateLimite.setMonth(dateLimite.getMonth() + 1);
                        const remindersNettoyes = reminders
                            .filter(r => {
                                const reminderDate = new Date(r.date);
                                return reminderDate <= dateLimite;
                            })
                            .sort((a, b) => new Date(a.date) - new Date(b.date))
                            .slice(0, 20);
                        localStorage.setItem('calendarReminders', JSON.stringify(remindersNettoyes));
                        espaceLibere += tailleAvant - localStorage.getItem('calendarReminders').length;
                        console.log('   ✓ Rappels nettoyés (20 max conservés)');
                    }
                } catch (e) {
                    localStorage.removeItem('calendarReminders');
                    espaceLibere += localStorage.getItem('calendarReminders')?.length || 0;
                }
            }
            
            // Supprimer les autres clés non essentielles
            for (const key of Object.keys(localStorage)) {
                for (const pattern of clesANettoyer) {
                    if (key.startsWith(pattern) || key.includes(pattern)) {
                        const taille = localStorage.getItem(key)?.length || 0;
                        localStorage.removeItem(key);
                        espaceLibere += taille;
                        console.log(`   ✓ Clé supprimée: ${key}`);
                    }
                }
            }
            
            // Nettoyer les anciens backups (garder seulement les 3 plus récents)
            const backupKeys = Object.keys(localStorage).filter(k => k.startsWith('backup_'));
            if (backupKeys.length > 3) {
                const backups = backupKeys.map(k => ({
                    key: k,
                    date: new Date(JSON.parse(localStorage.getItem(k) || '{}').timestamp || 0)
                })).sort((a, b) => b.date - a.date);
                
                // Supprimer les anciens backups
                for (let i = 3; i < backups.length; i++) {
                    const taille = localStorage.getItem(backups[i].key)?.length || 0;
                    localStorage.removeItem(backups[i].key);
                    espaceLibere += taille;
                    console.log(`   ✓ Backup supprimé: ${backups[i].key}`);
                }
            }
            
            console.log(`✅ Nettoyage terminé: ~${(espaceLibere / 1024).toFixed(2)} KB libérés`);
            return espaceLibere > 0;
            
        } catch (error) {
            console.error('❌ Erreur lors du nettoyage:', error);
            return false;
        }
    }

    /**
     * Afficher un message à l'utilisateur concernant le quota localStorage
     */
    afficherMessageQuota(message, isError = false) {
        const messageDiv = document.createElement('div');
        messageDiv.style.cssText = `
            position: fixed;
            top: 20px;
            right: 20px;
            background: ${isError ? 'linear-gradient(135deg, #ef4444 0%, #dc2626 100%)' : 'linear-gradient(135deg, #10b981 0%, #059669 100%)'};
            color: white;
            padding: 20px 24px;
            border-radius: 12px;
            box-shadow: 0 8px 24px rgba(0, 0, 0, 0.3);
            z-index: 10001;
            max-width: 400px;
            animation: slideInRight 0.3s ease-out;
        `;
        
        messageDiv.innerHTML = `
            <div style="display: flex; align-items: flex-start; gap: 12px;">
                <span style="font-size: 28px;">${isError ? '⚠️' : '✅'}</span>
                <div style="flex: 1;">
                    <div style="font-weight: 700; font-size: 16px; margin-bottom: 8px;">
                        ${isError ? 'Espace de stockage insuffisant' : 'Espace libéré'}
                    </div>
                    <div style="font-size: 14px; opacity: 0.95; line-height: 1.5; margin-bottom: 12px;">
                        ${message}
                    </div>
                    ${isError ? `
                        <div style="font-size: 13px; opacity: 0.9; margin-top: 8px; padding-top: 8px; border-top: 1px solid rgba(255,255,255,0.2);">
                            💡 <strong>Solutions :</strong><br>
                            • Exporter vos données<br>
                            • Supprimer des exercices anciens<br>
                            • Nettoyer l'historique
                        </div>
                    ` : ''}
                </div>
                <button onclick="this.parentElement.parentElement.remove()" style="
                    background: rgba(255,255,255,0.2);
                    border: none;
                    color: white;
                    width: 24px;
                    height: 24px;
                    border-radius: 50%;
                    cursor: pointer;
                    font-size: 16px;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    padding: 0;
                    margin-left: 8px;
                ">×</button>
            </div>
        `;
        
        document.body.appendChild(messageDiv);
        
        var delais = typeof window.getDelaisParametres === 'function' ? window.getDelaisParametres() : {};
        var displayMs = isError ? (delais.messageDisplayErrorLongMs ?? 15000) : (delais.messageErrorDisplayMs ?? 8000);
        var fadeMs = delais.validationMessageFadeMs ?? 300;
        setTimeout(function() {
            messageDiv.style.animation = 'fadeOut ' + (fadeMs / 1000) + 's ease-out';
            setTimeout(function() { messageDiv.remove(); }, fadeMs);
        }, displayMs);
    }

    logCurrentState() {
        console.log('📊 État actuel DataManager:');
        console.log('   Comptes:', this.administrateurs.length);
        console.log('   Admin actuel:', this.currentAdminId || 'Aucun');
        
        const stats = this.getStats();
        console.log('📈 Statistiques détaillées:');
        console.log('   • Total comptes:', stats.totalComptes);
        console.log('   • Comptes avec société:', stats.comptesAvecSociete);
        console.log('   • Total exercices:', stats.totalExercices);
        console.log('   • Taux de complétion:', stats.tauxCompletion + '%');
        
        // Afficher aussi en tableau si disponible
        try {
            console.table(stats);
        } catch (e) {
            // Fallback si console.table n'est pas disponible
            console.log('   Détails:', stats);
        }
    }

    /**
     * Versioning (annulation/restauration) : ajoute un snapshot avant écriture.
     * Stockage séparé dans `finaxis_version_history` pour ne pas polluer adminAccounts.
     */
    _appendVersionSnapshotIfEnabled() {
        try {
            if (typeof localStorage === 'undefined') return;
            const current = this.getCurrentAdministrateur ? this.getCurrentAdministrateur() : null;
            const soc = current?.societe;
            const enabled = soc?.parametres?.versioningEnabled === true;
            if (!enabled) return;

            const max = parseInt(soc?.parametres?.versioningMaxSnapshots) || FINAXIS_VERSION_HISTORY_MAX;
            if (max <= 0) return;

            const prev = localStorage.getItem(KEY_ADMIN_ACCOUNTS);
            if (!prev || typeof prev !== 'string') return;

            // Charger l'historique existant
            let history = [];
            try {
                const raw = localStorage.getItem(FINAXIS_VERSION_HISTORY_KEY);
                history = raw ? (JSON.parse(raw) || []) : [];
                if (!Array.isArray(history)) history = [];
            } catch (_) { history = []; }

            // Éviter d'empiler des doublons identiques
            const last = history.length > 0 ? history[history.length - 1] : null;
            if (last && last.data === prev) return;

            history.push({
                at: new Date().toISOString(),
                by: current?.id || current?.username || null,
                societeCodeInterne: soc?.codeInterne || null,
                data: prev
            });

            // Trimmer
            if (history.length > max) history = history.slice(-max);
            localStorage.setItem(FINAXIS_VERSION_HISTORY_KEY, JSON.stringify(history));
        } catch (e) {
            console.warn('Versioning snapshot:', e);
        }
    }

    /**
     * Restaurer la dernière version sauvegardée (undo).
     * @returns {{success:boolean, restoredAt?:string, error?:string}}
     */
    restoreLastVersion() {
        try {
            if (typeof localStorage === 'undefined') return { success: false, error: 'Stockage indisponible' };
            let history = [];
            try {
                const raw = localStorage.getItem(FINAXIS_VERSION_HISTORY_KEY);
                history = raw ? (JSON.parse(raw) || []) : [];
                if (!Array.isArray(history) || history.length === 0) return { success: false, error: 'Aucune version précédente' };
            } catch (_) {
                return { success: false, error: 'Historique de versions invalide' };
            }

            const last = history.pop();
            if (!last || !last.data) return { success: false, error: 'Snapshot manquant' };

            // Sauvegarde de sécurité avant restauration
            try { this._appendVersionSnapshotIfEnabled(); } catch (_) {}

            localStorage.setItem(KEY_ADMIN_ACCOUNTS, last.data);
            localStorage.setItem(FINAXIS_VERSION_HISTORY_KEY, JSON.stringify(history));
            this.loadFromLocalStorage();

            try {
                const adminId = this.getCurrentAdministrateur ? this.getCurrentAdministrateur()?.id : null;
                if (adminId) this.addAuditEvent(adminId, 'SOCIETE', 'modification', null, { restoredVersionAt: last.at }, { societeCodeInterne: last.societeCodeInterne || null });
            } catch (_) {}

            return { success: true, restoredAt: last.at };
        } catch (e) {
            return { success: false, error: (e && e.message) || String(e) };
        }
    }
}

// Exposer une commande debug pratique pour l'annulation/restauration
if (typeof window !== 'undefined') {
    try {
        window.finaxisVersioning = window.finaxisVersioning || {};
        window.finaxisVersioning.undo = function() {
            if (typeof window.dataManager === 'undefined' || typeof window.dataManager.restoreLastVersion !== 'function') return { success: false, error: 'DataManager indisponible' };
            return window.dataManager.restoreLastVersion();
        };
    } catch (_) {}
}

// ============================================
// INSTANCE GLOBALE
// ============================================

// Créer une instance unique du DataManager
const dataManager = new DataManager();

// Exposer globalement pour accès depuis autres modules
window.dataManager = dataManager;
window.formatRaisonSociale = formatRaisonSociale;

// Bootstrap : initialiser storageManager puis charger les données
// Exposer dataManagerReady pour que le dashboard attende la fin du chargement
window.dataManagerReady = (function boot() {
    const p = (typeof storageManager !== 'undefined' && storageManager.init)
        ? storageManager.init().then(function() { dataManager.initialize(); }).catch(function() { dataManager.initialize(); })
        : Promise.resolve().then(function() { dataManager.initialize(); });
    return p;
})();

// Exposer les classes pour utilisation externe si nécessaire
window.Administrateur = Administrateur;
window.Dirigeant = Dirigeant;
window.Societe = Societe;
window.Exercice = Exercice;
window.Vehicule = Vehicule;
window.Document = Document;
window.Juridique = Juridique;
window.Social = Social;
window.Fiscal = Fiscal;
window.Associe = Associe;
window.Client = Client;

// Log de chargement
if (typeof logger !== 'undefined') {
    logger.init('DataManager initialisé');
} else {
    console.log('✅ DataManager initialisé');
}
if (typeof logger === 'undefined' || logger.currentLevel >= logger.levels.DEBUG) {
    console.log('═══════════════════════════════════════════');
}

// Initialiser le Super-Admin si nécessaire
try {
    const superAdminResult = dataManager.initializeSuperAdmin();
    if (superAdminResult && superAdminResult.created) {
        console.log('⭐ Super-Administrateur créé automatiquement');
    } else if (superAdminResult && superAdminResult.exists) {
        // Vérifier que le Super-Admin a le bon mot de passe
        const superAdmin = superAdminResult.admin || dataManager.administrateurs.find(a => a.isSuperAdmin());
        if (superAdmin) {
            const superAdminEmail = (superAdmin.dirigeant?.email || superAdmin.username || '').trim().toLowerCase();
            if ((superAdmin.username === 'superadmin' || superAdminEmail === 'superadmin@demba.com') && superAdmin.password !== 'SuperAdmin2024!') {
                console.warn('⚠️ Correction du mot de passe Super-Admin...');
                superAdmin.password = 'SuperAdmin2024!';
                superAdmin.role = 'super-admin';
                // Sauvegarde automatique globale
                console.log('✅ Mot de passe corrigé');
            }
        }
    }
} catch (error) {
    console.error('❌ Erreur lors de l\'initialisation du Super-Admin:', error);
}

// Afficher les statistiques
if (typeof logger === 'undefined' || logger.currentLevel >= logger.levels.DEBUG) {
    console.log('═══════════════════════════════════════════');
    dataManager.logCurrentState();
    console.log('═══════════════════════════════════════════');
}

// Vérification finale de cohérence
// Suppression de la création automatique du Super-Admin lors de la vérification finale

