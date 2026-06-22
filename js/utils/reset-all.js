// ============================================
// SYSTÈME DE RÉINITIALISATION - RECODÉ V1.6+  
// ============================================

// Utilitaires internes
function notify(msg, type = 'info', duration = 4000) {
    if (typeof showNotification === 'function') {
        showNotification(msg, type, duration);
    } else if (typeof NotificationManager !== 'undefined' && NotificationManager.createNotification) {
        NotificationManager.createNotification({ message: msg, type, duration });
    } else {
        alert(msg);
    }
}

function escapeHtml(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

/** Identifiants Super-Admin par défaut (connexion par email ou username) */
const SUPERADMIN_EMAIL = 'superadmin@demba.com';
const SUPERADMIN_USERNAME = 'superadmin';
const SUPERADMIN_PASSWORD = 'SuperAdmin2024!';

function resetDataManager(recreateSuperAdmin = false, raisonSociale = '', siret = '') {
    if (typeof dataManager !== 'undefined') {
        dataManager.administrateurs = [];
        dataManager.currentAdminId = null;
        if (recreateSuperAdmin) {
            return recreateSuperAdminAccount(raisonSociale, siret);
        }
        return { success: true };
    }
    return { success: false, error: 'DataManager non disponible' };
}

/**
 * Afficher une modale pour saisir raison sociale et SIRET (obligatoires à chaque réinitialisation)
 * @returns {Promise<{raisonSociale: string, siret: string}>} ou reject si annulé
 */
function demanderRaisonSocialeEtSiret() {
    return new Promise((resolve, reject) => {
        const existingModal = document.getElementById('resetSocieteModal');
        if (existingModal) existingModal.remove();
        const overlay = document.createElement('div');
        overlay.id = 'resetSocieteModal';
        overlay.style.cssText = 'position:fixed;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,0.6);backdrop-filter:blur(4px);z-index:10001;display:flex;align-items:center;justify-content:center;padding:20px;';
        const modal = document.createElement('div');
        modal.style.cssText = 'background:white;border-radius:16px;box-shadow:0 20px 60px rgba(0,0,0,0.25);max-width:440px;width:100%;overflow:hidden;';
        modal.innerHTML = `
            <div style="background:linear-gradient(135deg,#ef4444 0%,#dc2626 100%);padding:24px;color:white;">
                <div style="font-size:18px;font-weight:700;">📋 Données du Super-Admin</div>
                <div style="font-size:13px;opacity:0.95;margin-top:4px;">Saisissez la raison sociale et le SIRET pour le compte Super-Admin</div>
            </div>
            <div style="padding:24px;">
                <div style="margin-bottom:16px;">
                    <label style="display:block;font-size:13px;font-weight:600;color:#374151;margin-bottom:6px;">Raison sociale <span style="color:#ef4444;">*</span></label>
                    <input type="text" id="resetSocieteRaisonSociale" placeholder="Ex: Ma Société SARL" style="width:100%;padding:12px 14px;border:2px solid #e2e8f0;border-radius:10px;font-size:14px;box-sizing:border-box;">
                    <div id="resetSocieteRaisonSocialeError" style="font-size:12px;color:#ef4444;margin-top:4px;display:none;"></div>
                </div>
                <div style="margin-bottom:20px;">
                    <label style="display:block;font-size:13px;font-weight:600;color:#374151;margin-bottom:6px;">SIRET (14 chiffres) <span style="color:#ef4444;">*</span></label>
                    <input type="text" id="resetSocieteSiret" placeholder="12345678901234" maxlength="17" inputmode="numeric" style="width:100%;padding:12px 14px;border:2px solid #e2e8f0;border-radius:10px;font-size:14px;box-sizing:border-box;">
                    <div id="resetSocieteSiretError" style="font-size:12px;color:#ef4444;margin-top:4px;display:none;"></div>
                </div>
                <div style="display:flex;gap:12px;justify-content:flex-end;">
                    <button type="button" id="resetSocieteCancelBtn" style="padding:10px 20px;border-radius:10px;font-weight:600;font-size:14px;background:white;border:2px solid #e2e8f0;color:#64748b;cursor:pointer;">Annuler</button>
                    <button type="button" id="resetSocieteConfirmBtn" style="padding:10px 24px;border-radius:10px;font-weight:600;font-size:14px;background:linear-gradient(135deg,#ef4444 0%,#dc2626 100%);color:white;border:none;cursor:pointer;">Valider</button>
                </div>
            </div>
        `;
        overlay.appendChild(modal);
        document.body.appendChild(overlay);
        const raisonSocialeInput = modal.querySelector('#resetSocieteRaisonSociale');
        const siretInput = modal.querySelector('#resetSocieteSiret');
        const raisonSocialeError = modal.querySelector('#resetSocieteRaisonSocialeError');
        const siretError = modal.querySelector('#resetSocieteSiretError');
        function fermer() { overlay.remove(); }
        function valider() {
            const rs = (raisonSocialeInput.value || '').trim();
            const siretNorm = (siretInput.value || '').replace(/\D/g, '');
            raisonSocialeError.style.display = 'none';
            raisonSocialeError.textContent = '';
            siretError.style.display = 'none';
            siretError.textContent = '';
            let ok = true;
            if (!rs) { raisonSocialeError.textContent = 'La raison sociale est obligatoire.'; raisonSocialeError.style.display = 'block'; ok = false; }
            if (!/^\d{14}$/.test(siretNorm)) { siretError.textContent = 'Le SIRET doit contenir 14 chiffres.'; siretError.style.display = 'block'; ok = false; }
            else if (siretNorm === '00000000000000') { siretError.textContent = 'Le SIRET ne peut pas être 00000000000000.'; siretError.style.display = 'block'; ok = false; }
            if (!ok) return;
            fermer();
            resolve({ raisonSociale: rs, siret: siretNorm });
        }
        modal.querySelector('#resetSocieteCancelBtn').onclick = () => { fermer(); reject(new Error('Annulé')); };
        modal.querySelector('#resetSocieteConfirmBtn').onclick = valider;
        overlay.onclick = (e) => { if (e.target === overlay) { fermer(); reject(new Error('Annulé')); } };
        raisonSocialeInput.onkeydown = siretInput.onkeydown = (e) => { if (e.key === 'Enter') valider(); };
        setTimeout(() => raisonSocialeInput.focus(), 100);
    });
}

/**
 * Confirmation de réinitialisation en fenêtre (modale),
 * pour éviter l'utilisation de confirm() natif pendant le reset.
 * @returns {Promise<boolean>}
 */
function demanderConfirmationReset(message, title) {
    return new Promise((resolve) => {
        const existingModal = document.getElementById('resetConfirmModal');
        if (existingModal) existingModal.remove();

        const overlay = document.createElement('div');
        overlay.id = 'resetConfirmModal';
        overlay.style.cssText = 'position:fixed;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,0.6);backdrop-filter:blur(4px);z-index:10001;display:flex;align-items:center;justify-content:center;padding:20px;';

        const modal = document.createElement('div');
        modal.style.cssText = 'background:white;border-radius:16px;box-shadow:0 20px 60px rgba(0,0,0,0.25);max-width:520px;width:100%;overflow:hidden;';

        modal.innerHTML = `
            <div style="background:linear-gradient(135deg,#ef4444 0%,#dc2626 100%);padding:24px;color:white;">
                <div style="font-size:18px;font-weight:700;">${escapeHtml(title || 'Confirmation')}</div>
                <div style="font-size:13px;opacity:0.95;margin-top:6px;white-space:pre-wrap;line-height:1.35;">${escapeHtml(message || '')}</div>
            </div>
            <div style="padding:24px;display:flex;gap:12px;justify-content:flex-end;">
                <button type="button" id="resetConfirmCancelBtn" style="padding:10px 20px;border-radius:10px;font-weight:600;font-size:14px;background:white;border:2px solid #e2e8f0;color:#64748b;cursor:pointer;">Annuler</button>
                <button type="button" id="resetConfirmOkBtn" style="padding:10px 24px;border-radius:10px;font-weight:700;font-size:14px;background:linear-gradient(135deg,#ef4444 0%,#dc2626 100%);color:white;border:none;cursor:pointer;">Continuer</button>
            </div>
        `;

        overlay.appendChild(modal);
        document.body.appendChild(overlay);

        function fermer() {
            try { overlay.remove(); } catch (_) {}
        }

        overlay.onclick = (e) => {
            if (e.target === overlay) {
                fermer();
                resolve(false);
            }
        };

        modal.querySelector('#resetConfirmCancelBtn').onclick = () => {
            fermer();
            resolve(false);
        };
        modal.querySelector('#resetConfirmOkBtn').onclick = () => {
            fermer();
            resolve(true);
        };
    });
}

/** Recréer le compte Super-Admin avec les identifiants par défaut (raison sociale et SIRET fournis) */
function recreateSuperAdminAccount(raisonSociale, siret) {
    if (typeof dataManager === 'undefined' || typeof dataManager.createAdministrateur !== 'function') {
        return { success: false, error: 'DataManager non disponible' };
    }
    const rs = (raisonSociale || '').trim();
    const siretNorm = (siret || '').replace(/\D/g, '');
    if (!rs) return { success: false, error: 'Raison sociale obligatoire.' };
    if (!/^\d{14}$/.test(siretNorm)) return { success: false, error: 'SIRET invalide (14 chiffres requis).' };
    if (siretNorm === '00000000000000') return { success: false, error: 'Le SIRET ne peut pas être 00000000000000.' };
    const year = new Date().getFullYear();
    const result = dataManager.createAdministrateur(
        SUPERADMIN_EMAIL,
        SUPERADMIN_PASSWORD,
        { titre: 'M.', nom: 'SUPER', prenom: 'Admin', email: 'superadmin@demba.com', telephone: '0600000000' },
        {
            raisonSociale: rs,
            siret: siretNorm,
            exercice: { dateDebut: year + '-01-01', dateFin: year + '-12-31' }
        },
        'super-admin'
    );
    if (result && result.success && result.admin) {
        result.admin.role = 'super-admin';
        dataManager.saveToLocalStorage();
        // Vérifier que les identifiants sont bien récupérés
        const testAuth = dataManager.authenticate(SUPERADMIN_EMAIL, SUPERADMIN_PASSWORD);
        if (!testAuth) {
            console.warn('⚠️ Vérification post-réinitialisation : authentification Super-Admin échouée');
        } else {
            console.log('✅ Super-Admin recréé et vérifié :', SUPERADMIN_EMAIL, '/', SUPERADMIN_PASSWORD);
        }
        return { success: true, admin: result.admin };
    }
    return { success: false, error: result?.error || 'Erreur création Super-Admin' };
}

function cleanGlobals() {
    if (typeof window.currentAdmin !== 'undefined') window.currentAdmin = null;
    if (typeof window.currentView !== 'undefined') window.currentView = null;
    if (typeof window.pageStability !== 'undefined') {
        window.pageStability.reloadBlocked = false;
        window.pageStability.viewChangeLock = false;
    }
}

function cleanSession() {
    localStorage.removeItem('isLoggedIn');
    localStorage.removeItem('currentUserId');
    localStorage.removeItem('currentUser');
    localStorage.removeItem('lastView');
    sessionStorage.removeItem('lastView');
    localStorage.removeItem('entityType');
}

// ============================================
// RÉINITIALISATION COMPLÈTE AVEC CONFIRMATION
// ============================================
function resetAll() {
    console.log('🔄 RÉINITIALISATION COMPLÈTE...');
    const msg = '⚠️ ATTENTION : Cette action va supprimer TOUTES les données !\n\n• Tous les comptes utilisateurs\n• Toutes les données de sociétés\n• Tous les EXERCICES\n• Toutes les configurations\n• Tous les paramètres\n\nVoulez-vous vraiment continuer ?';
    demanderConfirmationReset(msg, 'Confirmation').then(function(confirmed) {
    if (!confirmed) {
        console.log('❌ Réinitialisation annulée');
        return;
    }
    demanderRaisonSocialeEtSiret()
        .then(({ raisonSociale, siret }) => {
            try {
                localStorage.clear();
                const result = resetDataManager(true, raisonSociale, siret);
                cleanGlobals();
                cleanSession();
                if (result && result.success) {
                    notify('✅ Réinitialisation complète terminée !\n\nLe compte Super-Admin a été recréé.\nIdentifiant: ' + SUPERADMIN_USERNAME + '\nMot de passe: ' + SUPERADMIN_PASSWORD + '\nRedirection vers la page de connexion...', 'success', 5000);
                } else {
                    notify('❌ Erreur lors de la réinitialisation : ' + (result?.error || 'Erreur inconnue'), 'error', 6000);
                }
                setTimeout(() => window.location.replace('/login'), 2000);
            } catch (error) {
                console.error('❌ Erreur:', error);
                notify('❌ Erreur lors de la réinitialisation : ' + error.message, 'error', 6000);
                setTimeout(() => window.location.replace('/login'), 2000);
            }
        })
        .catch(() => console.log('❌ Réinitialisation annulée (données société non fournies)'));
    });
}

// ============================================
// RÉINITIALISATION SILENCIEUSE (SANS CONFIRMATION)
// ============================================
function resetAllSilent() {
    console.log('🔄 Réinitialisation silencieuse...');
    demanderRaisonSocialeEtSiret()
        .then(({ raisonSociale, siret }) => {
            try {
                localStorage.clear();
                const result = resetDataManager(true, raisonSociale, siret);
                cleanGlobals();
                cleanSession();
                if (result && result.success) {
                    notify('✅ Réinitialisation silencieuse terminée !\nSuper-Admin: ' + SUPERADMIN_USERNAME + ' / ' + SUPERADMIN_PASSWORD, 'success', 3000);
                } else {
                    notify('❌ Erreur : ' + (result?.error || 'Erreur inconnue'), 'error', 4000);
                }
                setTimeout(() => window.location.replace('/login'), 1000);
            } catch (error) {
                console.error('❌ Erreur:', error);
                notify('❌ Erreur : ' + error.message, 'error', 4000);
                setTimeout(() => window.location.replace('/login'), 1000);
            }
        })
        .catch(() => console.log('❌ Réinitialisation silencieuse annulée'));
}

// ============================================
// RÉINITIALISER UNIQUEMENT LES COMPTES
// ============================================
function resetAccounts(options) {
    options = options || {};
    const skipConfirmation = !!options.skipConfirmation;
    console.log('🔄 Réinitialisation des comptes (process unique)...');

    const msg = '⚠️ Cette action va supprimer TOUS les comptes utilisateurs !\n\nLe compte Super-Admin sera recréé. Vous devrez saisir la raison sociale et le SIRET.\n\nVoulez-vous continuer ?';
    const confirmPromise = skipConfirmation
        ? Promise.resolve(true)
        : demanderConfirmationReset(msg, 'Confirmation');

    confirmPromise.then(function(confirmed) {
        if (!confirmed) {
            console.log('❌ Réinitialisation annulée');
            return;
        }

        demanderRaisonSocialeEtSiret()
            .then(({ raisonSociale, siret }) => {
                try {
                    if (typeof dataManager === 'undefined') throw new Error('DataManager non disponible');
                    cleanSession();
                    dataManager.administrateurs = [];
                    dataManager.currentAdminId = null;
                    const result = recreateSuperAdminAccount(raisonSociale, siret);
                    if (result && result.success) {
                        notify('✅ Tous les comptes supprimés !\nLe compte Super-Admin a été recréé.\nIdentifiant: ' + SUPERADMIN_USERNAME + '\nMot de passe: ' + SUPERADMIN_PASSWORD + '\nRedirection vers la page de connexion...', 'success', 4000);
                        setTimeout(() => window.location.replace('/login'), 1500);
                    } else {
                        throw new Error(result?.error || 'Erreur lors de la création du Super-Admin');
                    }
                } catch (error) {
                    console.error('❌ Erreur:', error);
                    cleanSession();
                    notify('❌ Erreur : ' + error.message, 'error', 4000);
                    setTimeout(() => window.location.replace('/login'), 2000);
                }
            })
            .catch(() => console.log('❌ Réinitialisation annulée (données société non fournies)'));
    });
}

// Wrappers de compatibilité (tout passe par resetAccounts = process unique)
function resetAccountsOnly() {
    return resetAccounts({ skipConfirmation: false });
}

// ============================================
// SUPPRIMER TOUS LES COMPTES RAPIDEMENT (SANS CONFIRMATION)
// ============================================
window.deleteAllAccounts = function() {
    // Version accélérée : même process, juste sans confirmation.
    return resetAccounts({ skipConfirmation: true });
}

// ============================================
// EXPOSITION GLOBALE & ALIAS
// ============================================
window.resetAll = resetAll;
window.resetAllSilent = resetAllSilent;
window.resetAccountsOnly = resetAccountsOnly;
window.resetAllData = function() {
    console.log('🔄 Appel de resetAllData() - Utilisation de resetAccounts() (process unique)');
    resetAccounts({ skipConfirmation: false });
};
window.recreateSuperAdminAccount = recreateSuperAdminAccount;
window.resetAccounts = resetAccounts;

console.log('✅ Script de réinitialisation chargé');
console.log('📝 Commandes disponibles:');
console.log('   - resetAll() : Réinitialisation complète avec confirmation');
console.log('   - resetAllSilent() : Réinitialisation sans confirmation');
console.log('   - resetAccountsOnly() : Réinitialiser seulement les comptes');
console.log('   - deleteAllAccounts() : Supprimer tous les comptes rapidement');
console.log('   - resetAllData() : Alias pour resetAccountsOnly()');
console.log('🔑 Identifiants Super-Admin après réinitialisation : superadmin / SuperAdmin2024!');