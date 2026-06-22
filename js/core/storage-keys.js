/**
 * ============================================
 * 🔑 STORAGE KEYS - Clés de stockage centralisées
 * ============================================
 * Toutes les clés localStorage / StorageManager au même endroit.
 * Évite les typos et facilite les changements futurs (ex. préfixe, migration).
 * Utilisation : STORAGE_KEYS.ADMIN_ACCOUNTS, etc.
 */
(function(global) {
    'use strict';

    var STORAGE_KEYS = {
        ADMIN_ACCOUNTS: 'adminAccounts',
        ADMIN_ACCOUNTS_BACKUP: 'adminAccounts_backup',
        CURRENT_USER_ID: 'currentUserId',
        CURRENT_USER: 'currentUser',
        CURRENT_USER_TYPE: 'currentUserType',
        CURRENT_COMPTE_ETABLISSEMENT_ID: 'currentCompteEtablissementId',
        FINAXIS_AUDIT: 'finaxis_audit',
        FINAXIS_VERSION_HISTORY: 'finaxis_version_history',
        VIEW_FIELDS_CONFIG: 'finaxis_view_fields_config',
        NOTIFICATIONS: 'notifications',
        CALENDAR_REMINDERS: 'calendarReminders',
        BACKUP_LIST: 'backupList',
        FIELDS_CONFIGURATION: 'fieldsConfiguration',
        LAST_VIEW: 'lastView',
        ADMIN_SECTIONS_STATE: 'finaxis_admin_sections_state'
    };

    if (typeof global.STORAGE_KEYS === 'undefined') {
        global.STORAGE_KEYS = STORAGE_KEYS;
    }
})(typeof window !== 'undefined' ? window : this);
