/**
 * SCRIPT DE VÉRIFICATION DE LA SAUVEGARDE DES CHAMPS
 * 
 * Ce script vérifie que tous les champs de toutes les vues sont :
 * 1. Sauvegardés correctement lors de la modification
 * 2. Restaurés correctement au rechargement de la page
 * 
 * Utilisation : Ouvrir la console et exécuter window.verifierSauvegardeChamps()
 */

window.verifierSauvegardeChamps = function() {
    console.log('🔍 ════════════════════════════════════════════════════════════');
    console.log('🔍 VÉRIFICATION DE LA SAUVEGARDE DES CHAMPS');
    console.log('🔍 ════════════════════════════════════════════════════════════');
    
    if (!currentAdmin || !currentAdmin.societe) {
        console.error('❌ Aucune société trouvée');
        return;
    }
    
    const exercice = currentAdmin.societe.getExerciceActif();
    if (!exercice) {
        console.error('❌ Aucun exercice actif');
        return;
    }
    
    const resultats = {
        juridique: { sauvegardes: [], manquants: [], restaurations: [] },
        social: { sauvegardes: [], manquants: [], restaurations: [] },
        fiscal: { sauvegardes: [], manquants: [], restaurations: [] },
        associes: { sauvegardes: [], manquants: [], restaurations: [] },
        etablissements: { sauvegardes: [], manquants: [], restaurations: [] },
        participations: { sauvegardes: [], manquants: [], restaurations: [] },
        parametres: { sauvegardes: [], manquants: [], restaurations: [] },
        vehicules: { sauvegardes: [], manquants: [], restaurations: [] }
    };
    
    // ============================================
    // VÉRIFICATION JURIDIQUE
    // ============================================
    console.log('\n📋 Vérification JURIDIQUE...');
    const juridique = exercice.juridique;
    const champsJuridique = [
        'raisonSociale', 'formeJuridique', 'capitalSocial', 'siret', 'adresse',
        'codePostal', 'ville', 'dateCreation', 'numeroRCS', 'objetSocial',
        'dureeSociete', 'dateCloture', 'gestionSalaries'
    ];
    
    champsJuridique.forEach(champ => {
        const valeur = juridique[champ];
        if (valeur !== undefined && valeur !== null && valeur !== '') {
            resultats.juridique.sauvegardes.push(champ);
        } else {
            resultats.juridique.manquants.push(champ);
        }
        
        // Vérifier la restauration dans la vue
        const elementId = champ === 'numeroRCS' ? 'viewNumeroRCS' : 
                         champ.startsWith('view') ? champ : 
                         `view${champ.charAt(0).toUpperCase() + champ.slice(1)}`;
        const element = document.getElementById(elementId);
        if (element && valeur) {
            if (element.value === valeur || element.textContent === valeur) {
                resultats.juridique.restaurations.push(champ);
            }
        }
    });
    
    // ============================================
    // VÉRIFICATION SOCIAL (63 champs)
    // ============================================
    console.log('\n👷 Vérification SOCIAL (63 champs)...');
    const social = exercice.social;
    const champsSocial = [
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
    
    champsSocial.forEach(champ => {
        const valeur = social[champ];
        if (valeur !== undefined && valeur !== null && valeur !== '') {
            resultats.social.sauvegardes.push(champ);
        } else {
            resultats.social.manquants.push(champ);
        }
        
        // Vérifier la restauration
        const element = document.getElementById(champ);
        if (element && valeur) {
            if (element.value === String(valeur) || element.value === valeur) {
                resultats.social.restaurations.push(champ);
            }
        }
    });
    
    // ============================================
    // VÉRIFICATION FISCAL
    // ============================================
    console.log('\n💰 Vérification FISCAL...');
    const fiscal = exercice.fiscal;
    const champsFiscal = [
        'numeroTVA', 'regimeFiscal', 'typeImpot', 'categorieRevenu',
        'regimeTVA', 'jourDepotTVA', 'centreImpots',
        'commentaireFiscal', 'observationsFiscal'
    ];
    
    champsFiscal.forEach(champ => {
        const valeur = fiscal[champ];
        if (valeur !== undefined && valeur !== null && valeur !== '') {
            resultats.fiscal.sauvegardes.push(champ);
        } else {
            resultats.fiscal.manquants.push(champ);
        }
        
        // Vérifier la restauration
        const elementId = `view${champ.charAt(0).toUpperCase() + champ.slice(1)}`;
        const element = document.getElementById(elementId);
        if (element && valeur) {
            if (element.value === valeur || (element.selectedOptions && element.selectedOptions[0] && element.selectedOptions[0].value === valeur)) {
                resultats.fiscal.restaurations.push(champ);
            }
        }
    });
    
    // ============================================
    // VÉRIFICATION ASSOCIÉS
    // ============================================
    console.log('\n👥 Vérification ASSOCIÉS...');
    const associes = exercice.juridique.associes || [];
    resultats.associes.sauvegardes.push(`${associes.length} associé(s) sauvegardé(s)`);
    
    if (associes.length > 0) {
        const premierAssocie = associes[0];
        const champsAssocie = ['nom', 'prenom', 'email', 'telephone', 'nombreParts', 'montantParts'];
        champsAssocie.forEach(champ => {
            if (premierAssocie[champ] !== undefined && premierAssocie[champ] !== null && premierAssocie[champ] !== '') {
                resultats.associes.sauvegardes.push(`Associé 1 - ${champ}`);
            }
        });
    }
    
    // ============================================
    // VÉRIFICATION ÉTABLISSEMENTS
    // ============================================
    console.log('\n🏢 Vérification ÉTABLISSEMENTS...');
    const etablissements = exercice.juridique.etablissementsSecondaires || [];
    resultats.etablissements.sauvegardes.push(`${etablissements.length} établissement(s) sauvegardé(s)`);
    
    if (etablissements.length > 0) {
        const premierEtab = etablissements[0];
        const champsEtab = ['denomination', 'siret', 'adresse', 'codePostal', 'ville', 'telephone', 'email', 'activite'];
        champsEtab.forEach(champ => {
            if (premierEtab[champ] !== undefined && premierEtab[champ] !== null && premierEtab[champ] !== '') {
                resultats.etablissements.sauvegardes.push(`Établissement 1 - ${champ}`);
            }
        });
    }
    
    // ============================================
    // VÉRIFICATION PARTICIPATIONS
    // ============================================
    console.log('\n🔗 Vérification PARTICIPATIONS...');
    const participations = exercice.juridique.participations || [];
    resultats.participations.sauvegardes.push(`${participations.length} participation(s) sauvegardée(s)`);
    
    if (participations.length > 0) {
        const premierePart = participations[0];
        const champsPart = ['societe', 'forme', 'siren', 'siret', 'pourcentageCapital', 'pourcentageVote', 'role'];
        champsPart.forEach(champ => {
            if (premierePart[champ] !== undefined && premierePart[champ] !== null && premierePart[champ] !== '') {
                resultats.participations.sauvegardes.push(`Participation 1 - ${champ}`);
            }
        });
    }
    
    // ============================================
    // VÉRIFICATION PARAMÈTRES
    // ============================================
    console.log('\n⚙️ Vérification PARAMÈTRES...');
    const parametres = currentAdmin.societe.parametres || {};
    const champsParametres = ['gestionSalaries', 'etablissementsSecondaires', 'filialesParticipations'];
    
    champsParametres.forEach(champ => {
        const valeur = parametres[champ];
        if (valeur !== undefined && valeur !== null && valeur !== '') {
            resultats.parametres.sauvegardes.push(champ);
        } else {
            resultats.parametres.manquants.push(champ);
        }
    });
    
    // Vérifier aussi dans juridique
    if (juridique.gestionSalaries) {
        resultats.parametres.sauvegardes.push('gestionSalaries (dans juridique)');
    }
    
    // ============================================
    // RAPPORT FINAL
    // ============================================
    console.log('\n📊 ════════════════════════════════════════════════════════════');
    console.log('📊 RAPPORT DE VÉRIFICATION');
    console.log('📊 ════════════════════════════════════════════════════════════\n');
    
    Object.keys(resultats).forEach(section => {
        const res = resultats[section];
        console.log(`\n📌 ${section.toUpperCase()}:`);
        console.log(`   ✅ Champs sauvegardés: ${res.sauvegardes.length}`);
        if (res.sauvegardes.length > 0 && res.sauvegardes.length <= 10) {
            console.log(`      ${res.sauvegardes.join(', ')}`);
        }
        console.log(`   ⚠️  Champs manquants: ${res.manquants.length}`);
        if (res.manquants.length > 0 && res.manquants.length <= 10) {
            console.log(`      ${res.manquants.join(', ')}`);
        }
        console.log(`   🔄 Champs restaurés: ${res.restaurations.length}`);
    });
    
    // Vérification de la persistance dans localStorage
    console.log('\n💾 Vérification localStorage...');
    const savedData = localStorage.getItem('accounts');
    if (savedData) {
        try {
            const accounts = JSON.parse(savedData);
            if (accounts && accounts.length > 0) {
                console.log(`   ✅ Données sauvegardées dans localStorage (${accounts.length} compte(s))`);
            } else {
                console.log('   ⚠️  localStorage vide ou invalide');
            }
        } catch (e) {
            console.error('   ❌ Erreur lecture localStorage:', e);
        }
    } else {
        console.log('   ⚠️  Aucune donnée dans localStorage');
    }
    
    console.log('\n✅ Vérification terminée');
    console.log('💡 Pour tester la restauration, rechargez la page (F5)');
    
    return resultats;
};

console.log('✅ Script de vérification chargé');
console.log('💡 Exécutez: window.verifierSauvegardeChamps()');
