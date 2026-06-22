/**
 * Nom et libellés de l'application — modifier uniquement ici pour l’ensemble du projet.
 * Expose globalThis.__APP_BRAND__ pour les pages HTML classiques et est importé par Vite/React.
 * APP_VERSION : toujours celle du build (DEFAULTS) ; localStorage __finaxis_brand_v1__ ne peut plus la figer sur une ancienne valeur (réécriture au chargement si besoin).
 */
(function (g) {
  'use strict';

  var BRAND_STORAGE_KEY = '__finaxis_brand_v1__';
  var DEFAULTS = {
    APP_DISPLAY_NAME: 'Gestion Administrative',
    APP_PRODUCT_CODE: 'FINAXIS',
    APP_LONG_NAME: 'Application de Gestion Administrative & Comptable',
    APP_VERSION: '25.13'
  };

  function safeReadBrandStorage() {
    try {
      var raw = localStorage.getItem(BRAND_STORAGE_KEY);
      if (!raw) return {};
      var parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (_) {
      return {};
    }
  }

  function safeWriteBrandStorage(payload) {
    try {
      localStorage.setItem(BRAND_STORAGE_KEY, JSON.stringify(payload || {}));
      return true;
    } catch (_) {
      return false;
    }
  }

  function buildBrandConfig() {
    var stored = safeReadBrandStorage();
    var storedVer = stored.APP_VERSION != null ? String(stored.APP_VERSION).trim() : '';
    if (storedVer && storedVer !== String(DEFAULTS.APP_VERSION)) {
      try {
        var patch = {};
        for (var k in stored) {
          if (Object.prototype.hasOwnProperty.call(stored, k)) patch[k] = stored[k];
        }
        patch.APP_VERSION = DEFAULTS.APP_VERSION;
        safeWriteBrandStorage(patch);
      } catch (_) {}
    }
    return {
      APP_DISPLAY_NAME: String(stored.APP_DISPLAY_NAME || DEFAULTS.APP_DISPLAY_NAME),
      APP_PRODUCT_CODE: String(stored.APP_PRODUCT_CODE || DEFAULTS.APP_PRODUCT_CODE),
      APP_LONG_NAME: String(stored.APP_LONG_NAME || DEFAULTS.APP_LONG_NAME),
      /** Toujours la version du build : jamais primée par une valeur obsolète dans localStorage. */
      APP_VERSION: String(DEFAULTS.APP_VERSION)
    };
  }

  var current = buildBrandConfig();

  function applyDocumentTitle() {
    try {
      if (typeof document !== 'undefined') document.title = B.titleMain();
    } catch (_) {}
  }

  var B = {
    APP_DISPLAY_NAME: current.APP_DISPLAY_NAME,
    APP_PRODUCT_CODE: current.APP_PRODUCT_CODE,
    APP_LONG_NAME: current.APP_LONG_NAME,
    APP_VERSION: current.APP_VERSION,
    BRAND_STORAGE_KEY: BRAND_STORAGE_KEY,
    getBrandConfig: function() {
      return {
        APP_DISPLAY_NAME: B.APP_DISPLAY_NAME,
        APP_PRODUCT_CODE: B.APP_PRODUCT_CODE,
        APP_LONG_NAME: B.APP_LONG_NAME,
        APP_VERSION: B.APP_VERSION
      };
    },
    setBrandConfig: function(nextConfig) {
      var next = nextConfig && typeof nextConfig === 'object' ? nextConfig : {};
      var merged = {
        APP_DISPLAY_NAME: String(next.APP_DISPLAY_NAME || B.APP_DISPLAY_NAME || DEFAULTS.APP_DISPLAY_NAME).trim(),
        APP_PRODUCT_CODE: String(next.APP_PRODUCT_CODE || B.APP_PRODUCT_CODE || DEFAULTS.APP_PRODUCT_CODE).trim(),
        APP_LONG_NAME: String(next.APP_LONG_NAME || B.APP_LONG_NAME || DEFAULTS.APP_LONG_NAME).trim(),
        APP_VERSION: String(DEFAULTS.APP_VERSION)
      };
      if (!merged.APP_DISPLAY_NAME) merged.APP_DISPLAY_NAME = DEFAULTS.APP_DISPLAY_NAME;
      if (!merged.APP_PRODUCT_CODE) merged.APP_PRODUCT_CODE = DEFAULTS.APP_PRODUCT_CODE;
      if (!merged.APP_LONG_NAME) merged.APP_LONG_NAME = DEFAULTS.APP_LONG_NAME;
      B.APP_DISPLAY_NAME = merged.APP_DISPLAY_NAME;
      B.APP_PRODUCT_CODE = merged.APP_PRODUCT_CODE;
      B.APP_LONG_NAME = merged.APP_LONG_NAME;
      B.APP_VERSION = merged.APP_VERSION;
      safeWriteBrandStorage(merged);
      applyDocumentTitle();
      return B.getBrandConfig();
    },
    resetBrandConfig: function() {
      B.APP_DISPLAY_NAME = DEFAULTS.APP_DISPLAY_NAME;
      B.APP_PRODUCT_CODE = DEFAULTS.APP_PRODUCT_CODE;
      B.APP_LONG_NAME = DEFAULTS.APP_LONG_NAME;
      B.APP_VERSION = DEFAULTS.APP_VERSION;
      safeWriteBrandStorage({});
      applyDocumentTitle();
      return B.getBrandConfig();
    },
    versionLabel: function () {
      return 'v' + B.APP_VERSION;
    },
    /** Titre principal (SPA / accueil). */
    titleMain: function () {
      return B.APP_DISPLAY_NAME + ' - ' + B.APP_PRODUCT_CODE + ' ' + B.versionLabel();
    },
    /** Page connexion (SPA React /login). */
    titleLogin: function () {
      return 'Connexion - ' + B.APP_PRODUCT_CODE;
    },
    /** Page inscription. */
    titleSignup: function () {
      return 'Inscription - ' + B.APP_DISPLAY_NAME;
    },
    /** Dashboard HTML. */
    titleDashboard: function () {
      return 'Dashboard - ' + B.APP_DISPLAY_NAME;
    },
    /** Alias titre connexion (compatibilité). */
    titleLegacyLogin: function () {
      return 'Connexion - ' + B.APP_DISPLAY_NAME;
    }
  };

  g.__APP_BRAND__ = B;
})(typeof globalThis !== 'undefined' ? globalThis : typeof window !== 'undefined' ? window : this);
