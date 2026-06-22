/**
 * ============================================
 * 🔧 SCRIPT DE RÉPARATION SUPER-ADMIN
 * ============================================
 * 
 * Ce script permet de :
 * 1. Vérifier si le compte Super-Admin existe
 * 2. Réinitialiser le compte Super-Admin avec les identifiants corrects
 * 3. Diagnostiquer les problèmes de connexion
 * 
 * UTILISATION :
 * 1. Ouvrir la console du navigateur (F12)
 * 2. Copier-coller ce script
 * 3. Exécuter les fonctions selon vos besoins
 */

// ============================================
// DIAGNOSTIC
// ============================================

function diagnosticSuperAdmin() {
    console.log('🔍 DIAGNOSTIC SUPER-ADMIN');
    console.log('═══════════════════════════════════════════');
    
    // Vérifier dataManager
    if (typeof dataManager === 'undefined') {
        console.error('❌ dataManager non disponible');
        return;
    }
    
    // Charger les données
    dataManager.loadFromLocalStorage();
    
    console.log('📊 Comptes existants:', dataManager.administrateurs.length);
    
    // Chercher le Super-Admin
    const superAdmin = dataManager.administrateurs.find(a => {
        return a && (a.username === 'superadmin' || a.username === 'admin' || a.isSuperAdmin());
    });
    
    if (superAdmin) {
        console.log('✅ Super-Admin trouvé:');
        console.log('   Username:', superAdmin.username);
        console.log('   Password stocké:', superAdmin.password);
        console.log('   Password attendu:', 'SuperAdmin2024!');
        console.log('   Comparaison:', superAdmin.password === 'SuperAdmin2024!');
        console.log('   Longueur password stocké:', superAdmin.password ? superAdmin.password.length : 0);
        console.log('   Longueur password attendu:', 'SuperAdmin2024!'.length);
        console.log('   Rôle:', superAdmin.role);
        console.log('   ID:', superAdmin.id);
        
        // Test d'authentification
        console.log('\n🧪 TEST AUTHENTIFICATION:');
        const test1 = superAdmin.authenticate('SuperAdmin2024!');
        console.log('   authenticate("SuperAdmin2024!"):', test1);
        
        const test2 = dataManager.authenticate('superadmin', 'SuperAdmin2024!');
        console.log('   dataManager.authenticate("superadmin", "SuperAdmin2024!"):', test2 ? '✅ OK' : '❌ ÉCHEC');
        
    } else {
        console.log('❌ Aucun Super-Admin trouvé');
        console.log('   Usernames existants:', dataManager.administrateurs.map(a => a.username));
    }
    
    console.log('═══════════════════════════════════════════');
}

// ============================================
// RÉINITIALISER LE SUPER-ADMIN
// ============================================

function resetSuperAdmin() {
    console.log('🔧 RÉINITIALISATION SUPER-ADMIN');
    console.log('═══════════════════════════════════════════');
    
    if (typeof dataManager === 'undefined') {
        console.error('❌ dataManager non disponible');
        return;
    }
    
    // Charger les données
    dataManager.loadFromLocalStorage();
    
    // Supprimer l'ancien Super-Admin s'il existe
    const oldIndex = dataManager.administrateurs.findIndex(a => {
        return a && (a.username === 'superadmin' || a.username === 'admin' || a.isSuperAdmin());
    });
    
    if (oldIndex !== -1) {
        console.log('🗑️ Suppression ancien Super-Admin...');
        dataManager.administrateurs.splice(oldIndex, 1);
    }
    
    // Créer les données du dirigeant
    const dirigeantData = {
        titre: 'M.',
        nom: 'SUPER',
        prenom: 'Admin',
        email: 'superadmin@demba.com',
        telephone: '0600000000'
    };
    
    // Demander raison sociale et SIRET (non en dur)
    const raisonSociale = prompt('Raison sociale du Super-Admin :', '') || '';
    const siret = (prompt('SIRET (14 chiffres) :', '') || '').replace(/\D/g, '');
    if (!raisonSociale.trim() || !/^\d{14}$/.test(siret) || siret === '00000000000000') {
        console.error('❌ Raison sociale et SIRET valide (14 chiffres, ≠ 00000000000000) requis.');
        return;
    }
    const societeData = {
        raisonSociale: raisonSociale.trim(),
        siret: siret,
        exercice: {
            dateDebut: new Date().getFullYear() + '-01-01',
            dateFin: new Date().getFullYear() + '-12-31'
        }
    };
    
    // Créer le compte Super-Admin avec le mot de passe EXACT
    console.log('➕ Création nouveau Super-Admin...');
    const result = dataManager.createAdministrateur(
        'superadmin',
        'SuperAdmin2024!',  // Mot de passe exact, sans modification
        dirigeantData,
        societeData,
        'super-admin'
    );
    
    if (result.success) {
        console.log('✅ Super-Admin créé avec succès !');
        console.log('   Username: superadmin');
        console.log('   Password: SuperAdmin2024!');
        console.log('   ID:', result.admin.id);
        
        // Forcer le rôle super-admin
        result.admin.role = 'super-admin';
        // Sauvegarde automatique globale
        
        // Test d'authentification
        console.log('\n🧪 TEST AUTHENTIFICATION:');
        const testAuth = dataManager.authenticate('superadmin', 'SuperAdmin2024!');
        if (testAuth) {
            console.log('✅ Authentification réussie !');
        } else {
            console.error('❌ Authentification échouée !');
        }
        
    } else {
        console.error('❌ Erreur création Super-Admin:', result.error);
    }
    
    console.log('═══════════════════════════════════════════');
}

// ============================================
// CRÉER/RÉPARER LE SUPER-ADMIN (VERSION SIMPLE)
// ============================================

function fixSuperAdmin() {
    console.log('🔧 RÉPARATION RAPIDE SUPER-ADMIN');
    console.log('═══════════════════════════════════════════');
    
    if (typeof dataManager === 'undefined') {
        console.error('❌ dataManager non disponible');
        return;
    }
    
    // Charger les données
    dataManager.loadFromLocalStorage();
    
    // Trouver ou créer le Super-Admin
    let superAdmin = dataManager.administrateurs.find(a => {
        return a && (a.username === 'superadmin' || a.isSuperAdmin());
    });
    
    if (!superAdmin) {
        console.log('➕ Création du Super-Admin...');
        
        // Si aucun compte n'existe, utiliser initializeSuperAdmin
        if (dataManager.administrateurs.length === 0) {
            const result = dataManager.initializeSuperAdmin();
            if (result.success) {
                console.log('✅ Super-Admin créé via initializeSuperAdmin()');
                superAdmin = result.admin;
            }
        } else {
            // Créer manuellement
            const dirigeantData = {
                titre: 'M.',
                nom: 'SUPER',
                prenom: 'Admin',
                email: 'superadmin@demba.com',
                telephone: '0600000000'
            };
            
            const rs = prompt('Raison sociale du Super-Admin :', '') || '';
            const s = (prompt('SIRET (14 chiffres) :', '') || '').replace(/\D/g, '');
            if (!rs.trim() || !/^\d{14}$/.test(s) || s === '00000000000000') {
                console.error('❌ Raison sociale et SIRET valide requis.');
                return;
            }
            const societeData = {
                raisonSociale: rs.trim(),
                siret: s
            };
            
            const result = dataManager.createAdministrateur(
                'superadmin',
                'SuperAdmin2024!',
                dirigeantData,
                societeData,
                'super-admin'
            );
            
            if (result.success) {
                superAdmin = result.admin;
                superAdmin.role = 'super-admin';
            }
        }
    }
    
    if (superAdmin) {
        // Corriger le mot de passe si nécessaire
        console.log('🔑 Vérification du mot de passe...');
        console.log('   Password actuel:', superAdmin.password);
        
        if (superAdmin.password !== 'SuperAdmin2024!') {
            console.log('⚠️ Mot de passe incorrect, correction...');
            superAdmin.password = 'SuperAdmin2024!';
            superAdmin.role = 'super-admin';
            // Sauvegarde automatique globale
            console.log('✅ Mot de passe corrigé');
        }
        
        // Test final
        console.log('\n🧪 TEST FINAL:');
        const testAuth = dataManager.authenticate('superadmin', 'SuperAdmin2024!');
        if (testAuth) {
            console.log('✅ Authentification réussie !');
            console.log('✅ Vous pouvez maintenant vous connecter avec:');
            console.log('   Username: superadmin');
            console.log('   Password: SuperAdmin2024!');
        } else {
            console.error('❌ Authentification échouée !');
            console.log('   Vérifiez le mot de passe stocké:', superAdmin.password);
        }
    } else {
        console.error('❌ Impossible de créer/réparer le Super-Admin');
    }
    
    console.log('═══════════════════════════════════════════');
}

// Exposer les fonctions globalement
window.diagnosticSuperAdmin = diagnosticSuperAdmin;
window.resetSuperAdmin = resetSuperAdmin;
window.fixSuperAdmin = fixSuperAdmin;

console.log('✅ Script de réparation chargé !');
console.log('📝 Commandes disponibles:');
console.log('   - diagnosticSuperAdmin() : Diagnostiquer le problème');
console.log('   - resetSuperAdmin() : Réinitialiser complètement le Super-Admin');
console.log('   - fixSuperAdmin() : Réparer rapidement le Super-Admin');
