/**
 * Clés localStorage alignées sur l’ancienne app (`STORAGE_KEYS`).
 * Persistance métier : préférer `dispatchFinaxisDataSavedEvent()` pour notifier l’UI.
 */
export const STORAGE_KEYS = {
  ADMIN_ACCOUNTS: 'adminAccounts',
  CURRENT_USER_ID: 'currentUserId',
  CURRENT_USER: 'currentUser',
  CURRENT_USER_TYPE: 'currentUserType',
  CURRENT_COMPTE_ETABLISSEMENT_ID: 'currentCompteEtablissementId',
  CURRENT_SOCIETE_CODE: 'currentSocieteCode',
  LAST_VIEW: 'lastView',
  /** État d'avancement fiches sociale / comptable / juridique (par entité & exercice). */
  ETAT_AVANCEMENT_FICHES: 'finaxis_etat_avancement_fiches_v1',
};
