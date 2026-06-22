/**
 * ============================================
 * 📝 LOGGER - Système de logging centralisé
 * ============================================
 * 
 * Permet de contrôler le niveau de verbosité des logs
 * et de réduire le bruit dans la console
 */

class Logger {
    constructor() {
        // Niveaux de log disponibles
        this.levels = {
            NONE: 0,
            ERROR: 1,
            WARN: 2,
            INFO: 3,
            DEBUG: 4,
            VERBOSE: 5
        };

        // Niveau par défaut (INFO = messages importants uniquement)
        this.currentLevel = this.levels.INFO;

        // Charger la configuration depuis localStorage
        this.loadConfig();

        // Catégories de logs avec leurs niveaux par défaut
        this.categories = {
            'init': this.levels.INFO,      // Initialisation des modules
            'data': this.levels.INFO,      // Opérations sur les données
            'auth': this.levels.WARN,      // Authentification
            'save': this.levels.WARN,      // Sauvegardes
            'ui': this.levels.NONE,        // Interface utilisateur
            'validation': this.levels.WARN, // Validations
            'migration': this.levels.INFO, // Migrations
            'debug': this.levels.DEBUG     // Debug détaillé
        };
    }

    /**
     * Charger la configuration depuis localStorage
     */
    loadConfig() {
        try {
            const savedLevel = localStorage.getItem('logger_level');
            if (savedLevel !== null) {
                const level = parseInt(savedLevel, 10);
                if (level >= 0 && level <= 5) {
                    this.currentLevel = level;
                }
            }

            // Charger les catégories personnalisées
            const savedCategories = localStorage.getItem('logger_categories');
            if (savedCategories) {
                try {
                    const categories = JSON.parse(savedCategories);
                    Object.assign(this.categories, categories);
                } catch (e) {
                    console.warn('⚠️ Erreur parsing catégories logger:', e);
                }
            }
        } catch (e) {
            // Ignorer les erreurs de localStorage
        }
    }

    /**
     * Sauvegarder la configuration
     */
    saveConfig() {
        try {
            localStorage.setItem('logger_level', this.currentLevel.toString());
            localStorage.setItem('logger_categories', JSON.stringify(this.categories));
        } catch (e) {
            // Ignorer les erreurs de localStorage
        }
    }

    /**
     * Vérifier si un niveau doit être loggé
     */
    shouldLog(level, category = null) {
        // Si une catégorie est spécifiée, vérifier son niveau
        if (category && this.categories[category] !== undefined) {
            return level <= this.categories[category];
        }
        
        // Sinon, utiliser le niveau global
        return level <= this.currentLevel;
    }

    /**
     * Logger un message d'erreur
     */
    error(message, category = null) {
        if (this.shouldLog(this.levels.ERROR, category)) {
            console.error('❌', message);
        }
    }

    /**
     * Logger un avertissement
     */
    warn(message, category = null) {
        if (this.shouldLog(this.levels.WARN, category)) {
            console.warn('⚠️', message);
        }
    }

    /**
     * Logger une information
     */
    info(message, category = null) {
        if (this.shouldLog(this.levels.INFO, category)) {
            console.log('✅', message);
        }
    }

    /**
     * Logger un message de debug
     */
    debug(message, category = null) {
        if (this.shouldLog(this.levels.DEBUG, category)) {
            console.log('🔍', message);
        }
    }

    /**
     * Logger un message verbeux
     */
    verbose(message, category = null) {
        if (this.shouldLog(this.levels.VERBOSE, category)) {
            console.log('📝', message);
        }
    }

    /**
     * Logger une initialisation de module
     */
    init(message) {
        if (this.shouldLog(this.levels.INFO, 'init')) {
            console.log('✅', message);
        }
    }

    /**
     * Logger une opération de données
     */
    data(message) {
        if (this.shouldLog(this.levels.INFO, 'data')) {
            console.log('💾', message);
        }
    }

    /**
     * Logger une opération d'authentification
     */
    auth(message) {
        if (this.shouldLog(this.levels.WARN, 'auth')) {
            console.log('🔐', message);
        }
    }

    /**
     * Logger une sauvegarde
     */
    save(message) {
        if (this.shouldLog(this.levels.WARN, 'save')) {
            console.log('💾', message);
        }
    }

    /**
     * Logger une migration
     */
    migration(message) {
        if (this.shouldLog(this.levels.INFO, 'migration')) {
            console.log('🔄', message);
        }
    }

    /**
     * Définir le niveau de log global
     */
    setLevel(level) {
        if (typeof level === 'string') {
            level = this.levels[level.toUpperCase()] || this.levels.INFO;
        }
        this.currentLevel = level;
        this.saveConfig();
        this.info(`Niveau de log défini à: ${this.getLevelName(level)}`);
    }

    /**
     * Définir le niveau pour une catégorie
     */
    setCategoryLevel(category, level) {
        if (typeof level === 'string') {
            level = this.levels[level.toUpperCase()] || this.levels.INFO;
        }
        this.categories[category] = level;
        this.saveConfig();
        this.info(`Niveau de log pour "${category}" défini à: ${this.getLevelName(level)}`);
    }

    /**
     * Obtenir le nom du niveau
     */
    getLevelName(level) {
        for (const [name, value] of Object.entries(this.levels)) {
            if (value === level) {
                return name;
            }
        }
        return 'UNKNOWN';
    }

    /**
     * Afficher l'aide
     */
    help() {
        console.log(`
╔════════════════════════════════════════════════════════════╗
║                  📝 SYSTÈME DE LOGGING                     ║
╠════════════════════════════════════════════════════════════╣
║                                                            ║
║  Niveaux disponibles:                                      ║
║    • NONE (0)    : Aucun log                              ║
║    • ERROR (1)   : Erreurs uniquement                     ║
║    • WARN (2)    : Erreurs + Avertissements               ║
║    • INFO (3)    : Erreurs + Avertissements + Infos      ║
║    • DEBUG (4)   : Tous les logs sauf verbose            ║
║    • VERBOSE (5) : Tous les logs                           ║
║                                                            ║
║  Commandes disponibles:                                   ║
║    • logger.setLevel('INFO')     : Définir niveau global  ║
║    • logger.setLevel(3)           : Définir niveau (num)  ║
║    • logger.setCategoryLevel('init', 'NONE') : Catégorie   ║
║    • logger.help()                : Afficher cette aide  ║
║                                                            ║
║  Catégories disponibles:                                  ║
║    • init       : Initialisation des modules              ║
║    • data       : Opérations sur les données               ║
║    • auth       : Authentification                         ║
║    • save       : Sauvegardes                              ║
║    • ui         : Interface utilisateur                    ║
║    • validation : Validations                              ║
║    • migration  : Migrations                               ║
║    • debug      : Debug détaillé                           ║
║                                                            ║
║  Exemples:                                                 ║
║    logger.setLevel('WARN')        : Logs minimaux         ║
║    logger.setCategoryLevel('init', 'NONE') : Pas d'init   ║
║    logger.setCategoryLevel('auth', 'DEBUG') : Auth détaillé║
╚════════════════════════════════════════════════════════════╝
        `);
    }
}

// ============================================
// INSTANCE GLOBALE
// ============================================

const logger = new Logger();
window.logger = logger;

// Exposer les niveaux pour utilisation facile
window.LOG_LEVELS = logger.levels;

// Afficher l'aide au chargement si le niveau est DEBUG ou VERBOSE
if (logger.currentLevel >= logger.levels.DEBUG) {
    logger.info('Logger initialisé - Tapez logger.help() pour voir les commandes');
}
