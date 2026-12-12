(function (IPTV) {
  'use strict';
  // Stockage versionné. Règle : les clés hors "iptv.cache.*" sont des données utilisateur.
  // Tout changement de format → SCHEMA_VERSION + 1 et MIGRATIONS[nouvelle version].
  var PREFIX = 'iptv.';
  var SCHEMA_VERSION = 4;
  var mem = {}; // repli si localStorage plein ou indisponible

  function raw(k) {
    try { return localStorage.getItem(PREFIX + k); } catch (e) { return null; }
  }

  var store = {
    SCHEMA_VERSION: SCHEMA_VERSION,

    get: function (key, def) {
      if (Object.prototype.hasOwnProperty.call(mem, key)) return mem[key];
      var v = raw(key);
      if (v === null || v === undefined) return def;
      try { return JSON.parse(v); } catch (e) { return def; }
    },

    set: function (key, val) {
      try {
        localStorage.setItem(PREFIX + key, JSON.stringify(val));
        delete mem[key];
        return true;
      } catch (e) {
        // Quota : on libère d'abord le cache reconstructible, puis on réessaie
        if (key.indexOf('cache.') !== 0) {
          store.clearCache();
          try { localStorage.setItem(PREFIX + key, JSON.stringify(val)); delete mem[key]; return true; } catch (e2) { /* repli */ }
        }
        console.warn('[store] repli mémoire pour', key, e);
        mem[key] = val;
        return false;
      }
    },

    del: function (key) {
      delete mem[key];
      try { localStorage.removeItem(PREFIX + key); } catch (e) { /* rien */ }
    },

    keys: function () {
      var out = [];
      try {
        for (var i = 0; i < localStorage.length; i++) {
          var k = localStorage.key(i);
          if (k && k.indexOf(PREFIX) === 0) out.push(k.slice(PREFIX.length));
        }
      } catch (e) { /* rien */ }
      Object.keys(mem).forEach(function (k) { if (out.indexOf(k) < 0) out.push(k); });
      return out;
    },

    clearCache: function () {
      store.keys().forEach(function (k) { if (k.indexOf('cache.') === 0) store.del(k); });
    },

    // Migre de la version stockée vers SCHEMA_VERSION. Idempotent.
    migrate: function () {
      var cur = store.get('schema', 0);
      if (cur === SCHEMA_VERSION) return;
      if (cur > SCHEMA_VERSION) {
        // Données plus récentes que le code (retour arrière) : on ne touche à rien.
        console.warn('[store] schéma ' + cur + ' > code ' + SCHEMA_VERSION);
        return;
      }
      if (cur > 0) store.set('backup.v' + cur, store.exportAll());
      for (var v = cur + 1; v <= SCHEMA_VERSION; v++) {
        if (MIGRATIONS[v]) MIGRATIONS[v]();
        store.set('schema', v);
      }
    },

    // Sauvegarde : toutes les données utilisateur (pas le cache, pas les anciennes sauvegardes)
    exportAll: function () {
      var data = {};
      store.keys().forEach(function (k) {
        // lic.* : licence propre à cet appareil, jamais copiée sur une autre TV
        if (k.indexOf('cache.') === 0 || k.indexOf('backup.') === 0 || k.indexOf('lic.') === 0) return;
        data[k] = store.get(k);
      });
      return JSON.stringify({ app: 'iptv-tizen', schema: store.get('schema', SCHEMA_VERSION), at: Date.now(), data: data });
    },

    importAll: function (str) {
      var obj;
      try { obj = JSON.parse(str); } catch (e) { return false; }
      if (!obj || obj.app !== 'iptv-tizen' || !obj.data) return false;
      store.set('backup.beforeImport', store.exportAll());
      Object.keys(obj.data).forEach(function (k) {
        if (k === 'schema' || k.indexOf('lic.') === 0) return;
        store.set(k, obj.data[k]);
      });
      // La sauvegarde peut venir d'un schéma plus ancien : on rejoue les migrations
      store.set('schema', obj.schema || 1);
      store.migrate();
      return true;
    }
  };

  // MIGRATIONS[n] transforme le schéma n-1 en n.
  var MIGRATIONS = {
    1: function () {
      // Création initiale : valeurs par défaut sans écraser l'existant
      if (store.get('profiles') === undefined) store.set('profiles', []);
      if (store.get('sources') === undefined) store.set('sources', []);
      if (store.get('settings') === undefined) {
        store.set('settings', { hiddenCats: {}, catOrder: {}, kidCats: null, refreshHours: 6, aspect: 'auto' });
      }
    },
    2: function () {
      // Goûts du profil (styles choisis) + rafraîchissement automatique 1 fois par jour
      var list = store.get('profiles', []) || [];
      list.forEach(function (p) { if (!Array.isArray(p.likes)) p.likes = []; });
      store.set('profiles', list);
      var s = store.get('settings', {}) || {};
      if (!s.refreshHours || s.refreshHours === 6) s.refreshHours = 24;
      store.set('settings', s);
    },
    3: function () {
      // Club de foot favori du profil (id ESPN) : Paris Saint-Germain pour « Ben » et « Liham », les autres goûts ne bougent pas
      var list = store.get('profiles', []) || [];
      list.forEach(function (p) {
        if (p.club === undefined && /^\s*(ben|liham)\s*$/i.test(String(p.name || ''))) p.club = '160';
      });
      store.set('profiles', list);
    },
    4: function () {
      // Équipe nationale favorite (id ESPN) : France (478) pour « Ben » et « Liham »
      var list = store.get('profiles', []) || [];
      list.forEach(function (p) {
        if (p.nation === undefined && /^\s*(ben|liham)\s*$/i.test(String(p.name || ''))) p.nation = '478';
      });
      store.set('profiles', list);
    }
  };
  store.MIGRATIONS = MIGRATIONS;

  IPTV.store = store;
})(window.IPTV);
