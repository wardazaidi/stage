/**
 * ============================================
 * 🛡️ SECURITY UTILS - UTILITAIRES DE SÉCURITÉ
 * ============================================
 * 
 * Module centralisé pour :
 * - Validation et sanitization des entrées
 * - Protection XSS
 * - Gestion des tentatives de connexion
 * - Validation des formats
 */

// ============================================
// CONSTANTES DE SÉCURITÉ
// ============================================

const SECURITY_CONFIG = {
    MAX_LOGIN_ATTEMPTS: 5,
    LOCKOUT_DURATION: 1 * 60 * 1000, // 1 minute en millisecondes
    MIN_PASSWORD_LENGTH: 8,
    MAX_PASSWORD_LENGTH: 128,
    MIN_USERNAME_LENGTH: 3,
    MAX_USERNAME_LENGTH: 50,
    USERNAME_REGEX: /^[a-zA-Z0-9_\-]+$/,
    EMAIL_REGEX: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
    SIRET_REGEX: /^\d{14}$/,
    /** SIRET invalide : ne peut pas être égal à 14 zéros */
    SIRET_ZERO_INVALIDE: '00000000000000',
    PHONE_REGEX: /^[0-9+\s\-()]+$/
};

// ============================================
// GESTION DES TENTATIVES DE CONNEXION
// ============================================

class LoginAttemptManager {
    constructor() {
        this.storageKey = 'loginAttempts';
        this.loadAttempts();
    }

    loadAttempts() {
        try {
            const stored = localStorage.getItem(this.storageKey);
            this.attempts = stored ? JSON.parse(stored) : {};
        } catch (error) {
            console.error('❌ Erreur chargement tentatives:', error);
            this.attempts = {};
        }
    }

    saveAttempts() {
        try {
            localStorage.setItem(this.storageKey, JSON.stringify(this.attempts));
        } catch (error) {
            console.error('❌ Erreur sauvegarde tentatives:', error);
        }
    }

    recordAttempt(username, success) {
        const now = Date.now();
        
        if (!this.attempts[username]) {
            this.attempts[username] = {
                count: 0,
                lastAttempt: 0,
                lockedUntil: 0
            };
        }

        const userAttempts = this.attempts[username];

        if (success) {
            // Réinitialiser en cas de succès
            userAttempts.count = 0;
            userAttempts.lockedUntil = 0;
        } else {
            // Incrémenter les tentatives échouées
            userAttempts.count++;
            userAttempts.lastAttempt = now;

            // Verrouiller si trop de tentatives
            if (userAttempts.count >= SECURITY_CONFIG.MAX_LOGIN_ATTEMPTS) {
                userAttempts.lockedUntil = now + SECURITY_CONFIG.LOCKOUT_DURATION;
                console.warn(`🔒 Compte ${username} verrouillé pour ${SECURITY_CONFIG.LOCKOUT_DURATION / 60000} minutes`);
            }
        }

        this.saveAttempts();
    }

    isLocked(username) {
        if (!this.attempts[username]) {
            return false;
        }

        const userAttempts = this.attempts[username];
        const now = Date.now();

        // Vérifier si le verrouillage a expiré
        if (userAttempts.lockedUntil > 0 && now < userAttempts.lockedUntil) {
            return true;
        }

        // Déverrouiller si le délai est expiré
        if (userAttempts.lockedUntil > 0 && now >= userAttempts.lockedUntil) {
            userAttempts.count = 0;
            userAttempts.lockedUntil = 0;
            this.saveAttempts();
        }

        return false;
    }

    getRemainingLockoutTime(username) {
        if (!this.attempts[username] || !this.isLocked(username)) {
            return 0;
        }

        const remaining = this.attempts[username].lockedUntil - Date.now();
        return Math.max(0, Math.ceil(remaining / 1000)); // en secondes
    }

    getRemainingAttempts(username) {
        if (!this.attempts[username]) {
            return SECURITY_CONFIG.MAX_LOGIN_ATTEMPTS;
        }

        if (this.isLocked(username)) {
            return 0;
        }

        return Math.max(0, SECURITY_CONFIG.MAX_LOGIN_ATTEMPTS - this.attempts[username].count);
    }
}

// Instance globale
const loginAttemptManager = new LoginAttemptManager();

// ============================================
// SANITIZATION ET VALIDATION
// ============================================

class SecurityUtils {
    /**
     * Sanitize une chaîne pour prévenir XSS
     */
    static sanitizeString(str) {
        if (typeof str !== 'string') {
            return '';
        }

        const div = document.createElement('div');
        div.textContent = str;
        return div.innerHTML;
    }

    /**
     * Échapper les caractères HTML
     */
    static escapeHtml(text) {
        if (typeof text !== 'string') {
            return '';
        }

        const map = {
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#039;'
        };

        return text.replace(/[&<>"']/g, m => map[m]);
    }

    /**
     * Valider et nettoyer un username
     */
    static validateUsername(username) {
        if (!username || typeof username !== 'string') {
            return { valid: false, error: 'Le nom d\'utilisateur est requis' };
        }

        const trimmed = username.trim();

        if (trimmed.length < SECURITY_CONFIG.MIN_USERNAME_LENGTH) {
            return { 
                valid: false, 
                error: `Le nom d'utilisateur doit contenir au moins ${SECURITY_CONFIG.MIN_USERNAME_LENGTH} caractères` 
            };
        }

        if (trimmed.length > SECURITY_CONFIG.MAX_USERNAME_LENGTH) {
            return { 
                valid: false, 
                error: `Le nom d'utilisateur ne peut pas dépasser ${SECURITY_CONFIG.MAX_USERNAME_LENGTH} caractères` 
            };
        }

        if (!SECURITY_CONFIG.USERNAME_REGEX.test(trimmed)) {
            return { 
                valid: false, 
                error: 'Le nom d\'utilisateur ne peut contenir que des lettres, chiffres, tirets et underscores (pas de point)' 
            };
        }

        return { valid: true, value: trimmed };
    }

    /**
     * Valider un mot de passe
     */
    static validatePassword(password, confirmPassword = null) {
        if (!password || typeof password !== 'string') {
            return { valid: false, error: 'Le mot de passe est requis' };
        }

        if (password.length < SECURITY_CONFIG.MIN_PASSWORD_LENGTH) {
            return { 
                valid: false, 
                error: `Le mot de passe doit contenir au moins ${SECURITY_CONFIG.MIN_PASSWORD_LENGTH} caractères` 
            };
        }

        if (password.length > SECURITY_CONFIG.MAX_PASSWORD_LENGTH) {
            return { 
                valid: false, 
                error: `Le mot de passe ne peut pas dépasser ${SECURITY_CONFIG.MAX_PASSWORD_LENGTH} caractères` 
            };
        }

        // Vérifier la confirmation si fournie
        if (confirmPassword !== null && password !== confirmPassword) {
            return { valid: false, error: 'Les mots de passe ne correspondent pas' };
        }

        return { valid: true, value: password };
    }

    /**
     * Valider un email
     */
    static validateEmail(email) {
        if (!email || typeof email !== 'string') {
            return { valid: false, error: 'L\'email est requis' };
        }

        const trimmed = email.trim().toLowerCase();

        if (!SECURITY_CONFIG.EMAIL_REGEX.test(trimmed)) {
            return { valid: false, error: 'Format d\'email invalide' };
        }

        if (trimmed.length > 255) {
            return { valid: false, error: 'L\'email est trop long' };
        }

        return { valid: true, value: trimmed };
    }

    /**
     * Valider un SIRET
     */
    static validateSIRET(siret) {
        if (!siret || typeof siret !== 'string') {
            return { valid: false, error: 'Le SIRET est requis' };
        }

        // Nettoyer (enlever espaces, tirets)
        const cleaned = siret.replace(/[\s\-]/g, '');

        if (!SECURITY_CONFIG.SIRET_REGEX.test(cleaned)) {
            return { valid: false, error: 'Le SIRET doit contenir exactement 14 chiffres' };
        }

        if (cleaned === SECURITY_CONFIG.SIRET_ZERO_INVALIDE) {
            return { valid: false, error: 'Le SIRET ne peut pas être égal à 00000000000000' };
        }

        return { valid: true, value: cleaned };
    }

    /**
     * Valider un téléphone
     */
    static validatePhone(phone) {
        if (!phone || typeof phone !== 'string') {
            return { valid: false, error: 'Le téléphone est requis' };
        }

        const trimmed = phone.trim();

        if (trimmed.length < 8 || trimmed.length > 20) {
            return { valid: false, error: 'Le numéro de téléphone doit contenir entre 8 et 20 caractères' };
        }

        if (!SECURITY_CONFIG.PHONE_REGEX.test(trimmed)) {
            return { valid: false, error: 'Format de téléphone invalide' };
        }

        return { valid: true, value: trimmed };
    }

    /**
     * Valider que les données ne sont pas null/undefined
     */
    static validateRequired(value, fieldName) {
        if (value === null || value === undefined || value === '') {
            return { valid: false, error: `${fieldName} est requis` };
        }
        return { valid: true, value };
    }

    /**
     * Vérifier l'intégrité des données
     */
    static validateDataIntegrity(data, schema) {
        const errors = [];

        for (const [key, validator] of Object.entries(schema)) {
            if (!(key in data)) {
                errors.push(`Champ manquant: ${key}`);
                continue;
            }

            const result = validator(data[key]);
            if (!result.valid) {
                errors.push(`${key}: ${result.error}`);
            }
        }

        return {
            valid: errors.length === 0,
            errors: errors
        };
    }

    /**
     * Protection contre les injections dans les requêtes
     */
    static sanitizeForStorage(data) {
        if (typeof data === 'string') {
            return this.escapeHtml(data);
        }

        if (Array.isArray(data)) {
            return data.map(item => this.sanitizeForStorage(item));
        }

        if (data && typeof data === 'object') {
            const sanitized = {};
            for (const [key, value] of Object.entries(data)) {
                sanitized[this.escapeHtml(String(key))] = this.sanitizeForStorage(value);
            }
            return sanitized;
        }

        return data;
    }
}

// ============================================
// STORAGE SPACE HELPER (espace localStorage utilisé)
// Note: Ne pas confondre avec StorageManager de storage-manager.js
// ============================================

class StorageSpaceHelper {
    static getUsedSpace() {
        let total = 0;
        for (const key in localStorage) {
            if (Object.prototype.hasOwnProperty.call(localStorage, key)) {
                total += localStorage[key].length + key.length;
            }
        }
        return total;
    }
}

// ============================================
// EXPORTS
// ============================================

// Exposer les utilitaires globalement
window.SecurityUtils = SecurityUtils;
window.StorageSpaceHelper = StorageSpaceHelper;
window.loginAttemptManager = loginAttemptManager;
window.SECURITY_CONFIG = SECURITY_CONFIG;
/** Helper global pour échapper le HTML (anti-XSS). À utiliser avant toute injection dans innerHTML ou document.write. */
window.escapeHtml = (s) => SecurityUtils.escapeHtml(String(s ?? ''));

if (typeof logger !== 'undefined') {
    logger.init('Module Security Utils chargé');
} else {
    console.log('✅ Module Security Utils chargé');
}



