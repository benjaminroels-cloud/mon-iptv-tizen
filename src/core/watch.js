(function (IPTV) {
  'use strict';
  var P = IPTV.profiles;

  function all() { return P.data('watch', {}) || {}; }
  function save(w) { P.setData('watch', w); }

  // Vu en entier : au-delà de 90 % ou s'il reste moins de 5 minutes
  function isDone(pos, dur) {
    if (!dur || dur <= 0) return false;
    return pos >= dur * 0.9 || dur - pos < 300;
  }

  var watch = { isDone: isDone };

  watch.setProgress = function (itemId, pos, dur, meta) {
    if (!itemId) return;
    var w = all(), e = w[itemId] || {};
    e.pos = Math.max(0, Math.floor(pos || 0));
    if (dur > 0) e.dur = Math.floor(dur);
    e.updated = Date.now();
    // Une fois vu, reste vu (sauf marquage manuel) ; mais on note quand même la position
    e.done = e.done || isDone(e.pos, e.dur);
    if (meta) ['kind', 'seriesId', 'season', 'episode', 'title', 'name'].forEach(function (k) { if (meta[k] !== undefined) e[k] = meta[k]; });
    w[itemId] = e;
    save(w);
    IPTV.bus.emit('watch:changed', itemId);
  };

  watch.get = function (itemId) { return all()[itemId] || null; };

  watch.status = function (itemId) {
    var e = all()[itemId];
    if (!e) return 'none';
    if (e.done) return 'done';
    return e.pos > 10 ? 'progress' : 'none';
  };

  // Position de reprise (0 si vu ou quasi pas commencé)
  watch.resumePos = function (itemId) {
    var e = all()[itemId];
    if (!e || e.done || e.pos < 30) return 0;
    return e.pos;
  };

  // Série : V si tous les épisodes disponibles vus, triangle si au moins un commencé
  watch.seriesStatus = function (seriesId, episodeIds) {
    var w = all();
    if (episodeIds && episodeIds.length) {
      var done = 0, started = false;
      episodeIds.forEach(function (id) {
        var e = w[id];
        if (e && e.done) { done++; started = true; } else if (e && e.pos > 10) started = true;
      });
      if (done === episodeIds.length) return 'done';
      return started ? 'progress' : 'none';
    }
    // Sans liste fournie : on utilise les épisodes connus mémorisés par newcontent
    var known = IPTV.newcontent && IPTV.newcontent.knownEpisodes(seriesId);
    if (known && known.length) return watch.seriesStatus(seriesId, known);
    var any = Object.keys(w).some(function (k) { return w[k].seriesId === seriesId && (w[k].done || w[k].pos > 10); });
    return any ? 'progress' : 'none';
  };

  watch.mark = function (itemId, done, meta) {
    var w = all(), e = w[itemId] || { pos: 0 };
    e.done = !!done;
    if (!done) e.pos = 0;
    else if (e.dur) e.pos = e.dur;
    e.updated = Date.now();
    if (meta) ['kind', 'seriesId', 'season', 'episode', 'title', 'name'].forEach(function (k) { if (meta[k] !== undefined) e[k] = meta[k]; });
    w[itemId] = e; // gardée même « non vue » (pos 0) : la synchronisation propage ainsi le retrait
    save(w);
    if (done && IPTV.newcontent) IPTV.newcontent.onEpisodesMarked([itemId]);
    IPTV.bus.emit('watch:changed', itemId);
  };

  // Marquer toute une série (liste d'épisodes)
  watch.markMany = function (episodes, done) {
    var w = all(), now = Date.now();
    episodes.forEach(function (ep) {
      var e = w[ep.id] || { pos: 0 };
      e.done = !!done; e.pos = done ? (e.dur || 0) : 0; e.updated = now;
      e.kind = 'episode'; e.seriesId = ep.seriesId; e.season = ep.season; e.episode = ep.episode; e.name = ep.name;
      w[ep.id] = e;
    });
    save(w);
    // Référence des épisodes connus (badge V de la série sans recharger ses infos)
    var sids = {};
    episodes.forEach(function (ep) { if (ep.seriesId) sids[ep.seriesId] = true; });
    if (IPTV.newcontent) {
      Object.keys(sids).forEach(function (s) { IPTV.newcontent.ensureBaseline(s); });
      if (done) IPTV.newcontent.onEpisodesMarked(episodes.map(function (ep) { return ep.id; }));
    }
    IPTV.bus.emit('watch:changed', null);
  };

  /**
   * « Reprendre la lecture » : films/épisodes en cours, plus récent d'abord.
   * Une série n'apparaît qu'une fois (son dernier épisode en cours).
   */
  watch.continueList = function () {
    var w = all(), seen = {}, out = [];
    Object.keys(w).map(function (id) { var e = w[id]; e.itemId = id; return e; })
      .filter(function (e) { return !e.done && e.pos > 10 && e.kind !== 'live'; })
      .sort(function (a, b) { return b.updated - a.updated; })
      .forEach(function (e) {
        if (e.seriesId) { if (seen[e.seriesId]) return; seen[e.seriesId] = true; }
        out.push(e);
      });
    return out;
  };

  watch.history = function () {
    var w = all();
    return Object.keys(w).map(function (id) { var e = w[id]; e.itemId = id; return e; })
      .filter(function (e) { return e.done || e.pos > 10; })
      .sort(function (a, b) { return b.updated - a.updated; });
  };

  // Séries regardées (au moins un épisode commencé) : {seriesId: lastUpdated}
  watch.watchedSeries = function () {
    var w = all(), out = {};
    Object.keys(w).forEach(function (id) {
      var e = w[id];
      if (e.seriesId && (e.done || e.pos > 10)) out[e.seriesId] = Math.max(out[e.seriesId] || 0, e.updated || 0);
    });
    return out;
  };

  watch.lastChannel = function () { return P.data('lastChannel', null); };
  watch.setLastChannel = function (id) { P.setData('lastChannel', id); };
  watch.prevChannel = function () { return P.data('prevChannel', null); };
  watch.setPrevChannel = function (id) { P.setData('prevChannel', id); };

  IPTV.watch = watch;
})(window.IPTV);
