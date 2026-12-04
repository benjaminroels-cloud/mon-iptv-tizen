(function (IPTV) {
  'use strict';
  var util = IPTV.util, store = IPTV.store;

  // Mot entier (ou début de mot) pour éviter « hot » → « hotel »
  function hasWord(text, word) {
    var i = text.indexOf(word);
    while (i >= 0) {
      var before = i === 0 ? ' ' : text[i - 1];
      var after = text[i + word.length] === undefined ? ' ' : text[i + word.length];
      if (!/[a-z0-9]/.test(before) && (!/[a-z0-9]/.test(after) || word.length >= 5)) return true;
      i = text.indexOf(word, i + 1);
    }
    return false;
  }

  var kids = {};

  // Le profil courant est-il un profil Enfant ?
  kids.active = function () {
    var p = IPTV.profiles && IPTV.profiles.current();
    return !!(p && p.type === 'kid');
  };

  kids.matches = function (name) {
    var n = util.norm(name).replace(/[|_\-\/]+/g, ' ');
    var kw = IPTV.kidsKeywords || { include: [], exclude: [] };
    if (kw.exclude.some(function (w) { return hasWord(n, w); })) return false;
    return kw.include.some(function (w) { return hasWord(n, w); });
  };

  // Présélection automatique par mots-clés (toutes sources, tous types)
  kids.autoSelect = function () {
    var out = [];
    ['live', 'movie', 'series'].forEach(function (k) {
      IPTV.catalog.allCategories(k).forEach(function (c) { if (kids.matches(c.name)) out.push(c.id); });
    });
    return out;
  };

  // Liste effective : réglage parent s'il existe, sinon présélection automatique
  kids.allowedList = function () {
    var s = store.get('settings', {}) || {};
    return Array.isArray(s.kidCats) ? s.kidCats : kids.autoSelect();
  };

  var cache = null, cacheAt = 0;
  kids.allowed = function (catId) {
    if (!cache || Date.now() - cacheAt > 2000) { cache = {}; kids.allowedList().forEach(function (id) { cache[id] = true; }); cacheAt = Date.now(); }
    return !!cache[catId];
  };

  kids.setAllowed = function (ids) {
    var s = store.get('settings', {}) || {};
    s.kidCats = ids;
    store.set('settings', s);
    cache = null;
  };

  kids.resetAuto = function () { kids.setAllowed(null); };

  IPTV.kids = kids;
})(window.IPTV);
