/**
 * Circuit API FINAXIS — pont parent (shell React) ou implémentation locale.
 * Source de vérité des règles : `src/lib/finaxisApiCircuit.js` (même clé localStorage).
 */
(function (global) {
  'use strict';
  try {
    if (global.self !== global.top && global.parent && global.parent.FinaxisApiCircuit) {
      global.FinaxisApiCircuit = global.parent.FinaxisApiCircuit;
      return;
    }
  } catch (e) {}

  var KEY = '__finaxis_api_circuit_until__';
  var DEFAULT_MS = 90000;

  function unreachable(err) {
    if (!err) return false;
    var name = err.name || '';
    var msg = String(err.message || err);
    if (name === 'AbortError') return true;
    if (name === 'TypeError' && /failed to fetch|fetch/i.test(msg)) return true;
    return /NetworkError|Failed to fetch|ECONNREFUSED|Network request failed|load failed|aborted/i.test(msg);
  }

  function untilTs() {
    try {
      var raw = global.localStorage.getItem(KEY);
      if (!raw) return 0;
      var n = parseInt(raw, 10);
      return Number.isFinite(n) ? n : 0;
    } catch (_) {
      return 0;
    }
  }

  global.FinaxisApiCircuit = {
    isOpen: function () {
      var u = untilTs();
      if (!u) return false;
      if (global.Date.now() >= u) {
        try {
          global.localStorage.removeItem(KEY);
        } catch (_) {}
        return false;
      }
      return true;
    },

    open: function (ms) {
      ms = ms || DEFAULT_MS;
      try {
        var until = global.Date.now() + ms;
        var cur = untilTs();
        global.localStorage.setItem(KEY, String(Math.max(until, cur)));
      } catch (_) {}
    },

    close: function () {
      try {
        global.localStorage.removeItem(KEY);
      } catch (_) {}
    },

    registerFailure: function (err) {
      if (unreachable(err)) this.open();
    },

    registerSuccess: function () {
      this.close();
    },
  };
})(typeof window !== 'undefined' ? window : this);
