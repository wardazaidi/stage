/**
 * ============================================================
 * AUTO-LOGOUT — Déconnexion automatique (inactivité uniquement)
 * ============================================================
 *
 * INACTIVITÉ (timer réinitialisé à chaque activité utilisateur)
 * - Durée    : autoLogoutInactivityMs  (défaut 30 min)
 * - Warning  : autoLogoutWarningMs     (défaut 25 min — overlay + compte à rebours)
 * - Bouton   : « Rester connecté » annule la déconnexion
 *
 * ============================================================
 */
(function () {
    'use strict';

    function getMs(key, fallback) {
        return (typeof window.getDelaiParam === 'function')
            ? window.getDelaiParam(key, fallback)
            : fallback;
    }

    /* ── Paramètres ─────────────────────────────────────────────────────── */
    var DEFAULT_INACTIVITY_MS = 30 * 60 * 1000;
    var DEFAULT_WARNING_MS    = 25 * 60 * 1000;

    var INACTIVITY_MS = getMs('autoLogoutInactivityMs', DEFAULT_INACTIVITY_MS);
    var WARNING_MS    = Math.min(getMs('autoLogoutWarningMs', DEFAULT_WARNING_MS), Math.max(0, INACTIVITY_MS - 1000));
    var COUNTDOWN_S   = Math.max(1, Math.round((INACTIVITY_MS - WARNING_MS) / 1000));

    /* ── État inactivité ─────────────────────────────────────────────────── */
    var _warningTimer   = null;
    var _logoutTimer    = null;
    var _countdownTimer = null;
    var _overlayEl      = null;
    var _countdownEl    = null;
    var _remaining      = COUNTDOWN_S;
    var _countdownEndsAtMs = 0;

    /* ── Utilitaires ─────────────────────────────────────────────────────── */
    function formatCountdownMinutesSeconds(totalSec) {
        var sec = Math.max(0, Math.floor(Number(totalSec) || 0));
        var m = Math.floor(sec / 60);
        var s = sec % 60;
        return m + ' min ' + (s < 10 ? '0' : '') + s + ' s';
    }

    /* ════════════════════════════════════════════════════════════════════
     * 1. INACTIVITÉ
     * ════════════════════════════════════════════════════════════════════ */

    function createOverlay() {
        if (_overlayEl) return;
        var style = document.createElement('style');
        style.textContent = [
            '#autoLogoutOverlay{position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.55);backdrop-filter:blur(3px);display:flex;align-items:center;justify-content:center;animation:alFadeIn .25s ease;}',
            '@keyframes alFadeIn{from{opacity:0}to{opacity:1}}',
            '#autoLogoutBox{background:#fff;border-radius:16px;padding:40px 48px;text-align:center;max-width:420px;width:90%;box-shadow:0 20px 60px rgba(0,0,0,.35);animation:alSlideUp .25s ease;}',
            '@keyframes alSlideUp{from{transform:translateY(30px);opacity:0}to{transform:translateY(0);opacity:1}}',
            '#autoLogoutBox .al-icon{font-size:3rem;margin-bottom:12px;}',
            '#autoLogoutBox h2{margin:0 0 8px;font-size:1.4rem;color:#1a1a2e;}',
            '#autoLogoutBox p{margin:0 0 24px;color:#555;font-size:.95rem;}',
            '#autoLogoutCountdown{display:inline-block;min-width:160px;padding:14px 20px;line-height:1.25;border-radius:12px;background:#ef4444;color:#fff;font-size:1.35rem;font-weight:700;margin-bottom:28px;box-shadow:0 0 0 4px rgba(239,68,68,.2);animation:alPulse 1s ease infinite;}',
            '@keyframes alPulse{0%,100%{box-shadow:0 0 0 4px rgba(239,68,68,.2)}50%{box-shadow:0 0 0 10px rgba(239,68,68,.05)}}',
            '#autoLogoutBox .al-btn{display:inline-block;padding:12px 32px;border-radius:8px;background:#2563eb;color:#fff;font-size:1rem;font-weight:600;border:none;cursor:pointer;transition:background .2s;}',
            '#autoLogoutBox .al-btn:hover{background:#1d4ed8;}',
        ].join('\n');
        document.head.appendChild(style);

        _overlayEl = document.createElement('div');
        _overlayEl.id = 'autoLogoutOverlay';
        _overlayEl.innerHTML = [
            '<div id="autoLogoutBox">',
            '<div class="al-icon">⏱️</div>',
            '<h2>Session inactive</h2>',
            '<p>Vous allez être déconnecté automatiquement dans</p>',
            '<div id="autoLogoutCountdown" aria-live="polite">' + formatCountdownMinutesSeconds(COUNTDOWN_S) + '</div>',
            '<br>',
            '<button class="al-btn" id="autoLogoutStayBtn">Rester connecté</button>',
            '</div>',
        ].join('');
        document.body.appendChild(_overlayEl);
        _countdownEl = document.getElementById('autoLogoutCountdown');
        document.getElementById('autoLogoutStayBtn').addEventListener('click', function () { resetTimers(); });
    }

    function removeOverlay() {
        if (_overlayEl) { _overlayEl.remove(); _overlayEl = null; _countdownEl = null; }
    }

    function startCountdown() {
        stopCountdown();
        _remaining = COUNTDOWN_S;
        _countdownEndsAtMs = Date.now() + (_remaining * 1000);
        if (_countdownEl) _countdownEl.textContent = formatCountdownMinutesSeconds(_remaining);
        _countdownTimer = setInterval(function () {
            _remaining = Math.max(0, Math.ceil((_countdownEndsAtMs - Date.now()) / 1000));
            if (_countdownEl) _countdownEl.textContent = formatCountdownMinutesSeconds(_remaining);
            if (_remaining <= 0) stopCountdown();
        }, 1000);
    }

    function stopCountdown() {
        clearInterval(_countdownTimer);
        _countdownTimer = null;
        _countdownEndsAtMs = 0;
    }

    /* ════════════════════════════════════════════════════════════════════
     * Déconnexion effective
     * ════════════════════════════════════════════════════════════════════ */
    function performLogout(reason) {
        stopCountdown();
        removeOverlay();

        /* Cumuler le temps de connexion avant nettoyage */
        try {
            if (typeof window.stopPeriodicCumulFlush === 'function') window.stopPeriodicCumulFlush();
            if (typeof EspaceSessionBus !== 'undefined') {
                EspaceSessionBus.accumulateCumul('__HUB__');
                EspaceSessionBus.flush();
            }
            if (typeof window.accumulateConnectionTime === 'function') window.accumulateConnectionTime();
        } catch (_) {}

        var currentAdminId               = localStorage.getItem('currentUserId');
        var currentCompteEtablissementId = localStorage.getItem('currentCompteEtablissementId');
        if (typeof dataManager !== 'undefined') {
            try {
                if (currentAdminId && typeof dataManager.findAdministrateurById === 'function') {
                    var admin = dataManager.findAdministrateurById(currentAdminId);
                    if (admin) {
                        if (typeof admin.updateDerniereDeconnexion === 'function') admin.updateDerniereDeconnexion();
                        else admin.derniereDeconnexion = new Date().toISOString();
                        var codeSociete = admin.societeCouranteCodeInterne ? String(admin.societeCouranteCodeInterne).trim() : '';
                        if (codeSociete) {
                            if (typeof EspaceSessionBus !== 'undefined') {
                                EspaceSessionBus.deconnexion(codeSociete);
                                EspaceSessionBus.flush();
                            } else if (typeof admin.updateDerniereDeconnexionParSociete === 'function') {
                                admin.updateDerniereDeconnexionParSociete(codeSociete);
                            } else {
                                if (!admin.derniereDeconnexionParSociete || typeof admin.derniereDeconnexionParSociete !== 'object') admin.derniereDeconnexionParSociete = {};
                                admin.derniereDeconnexionParSociete[codeSociete] = new Date().toISOString();
                            }
                        }
                    }
                } else if (currentCompteEtablissementId && Array.isArray(dataManager.comptesEtablissement)) {
                    var compte = dataManager.comptesEtablissement.find(function (c) { return c && c.id === currentCompteEtablissementId; });
                    if (compte) {
                        if (typeof compte.updateDerniereDeconnexion === 'function') compte.updateDerniereDeconnexion();
                        else compte.derniereDeconnexion = new Date().toISOString();
                    }
                }
                if (typeof dataManager.saveToLocalStorage === 'function') dataManager.saveToLocalStorage();
            } catch (e) {
                console.warn('⚠️ Erreur sauvegarde date de déconnexion auto:', e);
            }
        }

        /* Nettoyage session */
        localStorage.removeItem('isLoggedIn');
        localStorage.removeItem('currentUserId');
        localStorage.removeItem('currentUser');
        localStorage.removeItem('currentUserType');
        localStorage.removeItem('currentCompteEtablissementId');
        localStorage.removeItem('lastView');
        localStorage.removeItem('currentSocieteSessionCode');
        sessionStorage.removeItem('lastView');

        if (typeof dataManager !== 'undefined') {
            dataManager.currentAdminId                = null;
            dataManager.currentUserType               = null;
            dataManager.currentCompteEtablissementId  = null;
        }
        if (typeof alerteManager !== 'undefined' && typeof alerteManager.arreterAutoRefresh === 'function') {
            alerteManager.arreterAutoRefresh();
        }

        /* Document cible : en iframe HUB (shell React), couvrir toute la fenêtre + quitter via top. */
        var rootDoc = document;
        try {
            if (window.top && window.top !== window && window.top.document && window.top.document.body) {
                rootDoc = window.top.document;
            }
        } catch (_) {}

        /* Écran de fin plein cadre */
        var msg = rootDoc.createElement('div');
        msg.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:#f8fafc;display:flex;flex-direction:column;align-items:center;justify-content:center;color:#0f172a;font-family:sans-serif;gap:16px;';
        var msgBody;
        if (reason === 'inactivity') {
            var dMin2 = Math.max(1, Math.round(INACTIVITY_MS / 60000));
            msgBody = 'Vous avez \u00e9t\u00e9 d\u00e9connect\u00e9 apr\u00e8s environ\u00a0' + dMin2 + '\u00a0minute' + (dMin2 > 1 ? 's' : '') + ' d\'inactivit\u00e9.';
        } else {
            msgBody = 'D\u00e9connexion en cours.';
        }
        msg.innerHTML = '<div style="font-size:3rem">\uD83D\uDD12</div><h2 style="margin:0;font-size:1.5rem">Session expir\u00e9e</h2><p style="margin:0;color:#475569;text-align:center;padding:0 20px;">' + msgBody + '</p>';
        rootDoc.body.appendChild(msg);

        setTimeout(function () {
            try {
                if (window.top && window.top !== window) {
                    /* Fermeture complète du shell React + iframe : même onglet. */
                    window.top.location.replace('/login');
                    return;
                }
            } catch (_) {}
            window.location.href = '/login';
        }, 2000);
    }

    /* ── Gestion timers inactivité ───────────────────────────────────────── */
    function clearTimers() {
        clearTimeout(_warningTimer);
        clearTimeout(_logoutTimer);
        _warningTimer = _logoutTimer = null;
    }

    function resetTimers() {
        clearTimers();
        stopCountdown();
        removeOverlay();
        _warningTimer = setTimeout(function () {
            createOverlay();
            startCountdown();
            _logoutTimer = setTimeout(function () { performLogout('inactivity'); }, INACTIVITY_MS - WARNING_MS);
        }, WARNING_MS);
    }

    /* ── Activité utilisateur ────────────────────────────────────────────── */
    var EVENTS = ['mousemove', 'mousedown', 'keydown', 'touchstart', 'scroll', 'click'];

    function onActivity() {
        if (_overlayEl) return;
        resetTimers();
    }

    /* ── Initialisation ──────────────────────────────────────────────────── */
    function init() {
        var logged = localStorage.getItem('isLoggedIn');
        if (logged !== 'true' && logged !== '"true"') return;

        EVENTS.forEach(function (ev) {
            document.addEventListener(ev, onActivity, { passive: true });
        });

        resetTimers();

        var im = Math.round(INACTIVITY_MS / 60000);
        console.log('\u23F1\uFE0F Auto-logout actif \u2014 inactivit\u00e9\u00a0: ~' + im + ' min');
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }

    /* ── Mise à jour dynamique depuis Délais & Jours ─────────────────────── */
    var _prevOnDelais = window.onDelaisParametresChanged;
    window.onDelaisParametresChanged = function (params) {
        if (typeof _prevOnDelais === 'function') _prevOnDelais(params);

        var newInactivity = (params && params.autoLogoutInactivityMs != null) ? Number(params.autoLogoutInactivityMs) : DEFAULT_INACTIVITY_MS;
        var newWarning    = (params && params.autoLogoutWarningMs    != null) ? Number(params.autoLogoutWarningMs)    : DEFAULT_WARNING_MS;

        INACTIVITY_MS = Math.max(1000, newInactivity);
        WARNING_MS    = Math.min(Math.max(0, newWarning), INACTIVITY_MS - 1000);
        COUNTDOWN_S   = Math.max(1, Math.round((INACTIVITY_MS - WARNING_MS) / 1000));

        resetTimers();
        console.log('\u23F1\uFE0F Auto-logout mis \u00e0 jour \u2014 inactivit\u00e9:', INACTIVITY_MS + 'ms');
    };

    /* ── API publique ────────────────────────────────────────────────────── */
    window.AutoLogout = {
        reset  : resetTimers,
        logout : function () { performLogout('manual'); },
        stop   : function () {
            clearTimers();
            stopCountdown();
            removeOverlay();
            EVENTS.forEach(function (ev) { document.removeEventListener(ev, onActivity); });
        },
    };
}());
