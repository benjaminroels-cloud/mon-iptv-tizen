(function (IPTV) {
  'use strict';
  var P = IPTV.profiles;

  /*
   * Suivi par profil : {itemId: {pos, dur, done, updated, kind, seriesId, season, episode, name, ck}}.
   * ck = clé de contenu (IPTV.catalog.contentKey) : le même film / épisode dans une autre playlist
   * (autre id) retrouve son « vu » et sa reprise ; l'entrée la plus récente des deux l'emporte.
   */
  var ver = 0; // change à chaque écriture (index des clés à reconstruire)
  function all() { return P.data('watch', {}) || {}; }
  function save(w) { P.setData('watch', w); ver++; }
  function ts(x) { return Number(x) || 0; }

  function ckFor(itemId, meta) {
    var C = IPTV.catalog;
    if (!C || !C.contentKey) return '';
    return C.contentKey(itemId) || (meta ? C.contentKey(meta) : '');
  }

  // clé de contenu -> id de l'entrée la plus récente
  var ckCache = { key: null, map: null };
  function ckMap(w) {
    var key = P.currentId() + '#' + ver;
    if (ckCache.key === key) return ckCache.map;
    var m = {};
    Object.keys(w).forEach(function (id) {
      var k = w[id].ck;
      if (k && (!m[k] || ts(w[id].updated) > ts(w[m[k]].updated))) m[k] = id;
    });
    ckCache = { key: key, map: m };
    return m;
  }

  // Entrée de cet id, ou de la même œuvre dans une autre playlist si elle est plus récente
  function entryOf(w, itemId) {
    var own = w[itemId], k = ckFor(itemId), altId = k ? ckMap(w)[k] : null, alt = altId ? w[altId] : null;
    if (alt && (!own || ts(alt.updated) > ts(own.updated))) return alt;
    return own || null;
  }

  // Entrée d'une autre playlist : ids de la playlist affichée (film / série de même clé)
  function translate(e) {
    var C = IPTV.catalog;
    if (!C || !e.ck || C.byId(e.itemId)) return e;
    if (e.ck.indexOf('m:') === 0) {
      var m = C.byContentKey(e.ck);
      if (m) e.itemId = m.id;
    } else if (e.ck.indexOf('e:') === 0) {
      var parts = e.ck.split(':'), s = C.byContentKey('s:' + parts[1]);
      if (s) e.seriesId = s.id;
    }
    return e;
  }

  function isDone(pos, dur) {
    if (!dur || dur <= 0) return false;
    return pos >= dur * 0.9 || dur - pos < 300;
  }

  var watch = { isDone: isDone };

  function setMeta(e, itemId, meta) {
    if (meta) ['kind', 'seriesId', 'season', 'episode', 'title', 'name'].forEach(function (k) { if (meta[k] !== undefined) e[k] = meta[k]; });
    var k = ckFor(itemId, e.kind ? e : meta);
    if (k) e.ck = k;
  }

  watch.setProgress = function (itemId, pos, dur, meta) {
    if (!itemId) return;
    var w = all(), prev = entryOf(w, itemId), e = w[itemId] || {};
    // Première lecture ici d'une œuvre déjà vue dans une autre playlist : le « vu » suit
    if (!w[itemId] && prev && prev.done) e.done = true;
    e.pos = Math.max(0, Math.floor(pos || 0));
    if (dur > 0) e.dur = Math.floor(dur);
    e.updated = Date.now();
    e.done = e.done || isDone(e.pos, e.dur);
    setMeta(e, itemId, meta);
    w[itemId] = e;
    save(w);
    IPTV.bus.emit('watch:changed', itemId);
  };

  watch.get = function (itemId) { return entryOf(all(), itemId); };

  watch.status = function (itemId) {
    var e = entryOf(all(), itemId);
    if (!e) return 'none';
    if (e.done) return 'done';
    return e.pos > 10 ? 'progress' : 'none';
  };

  watch.resumePos = function (itemId) {
    var e = entryOf(all(), itemId);
    if (!e || e.done || e.pos < 30) return 0;
    return e.pos;
  };

  watch.seriesStatus = function (seriesId, episodeIds) {
    var w = all();
    if (episodeIds && episodeIds.length) {
      var done = 0, started = false;
      episodeIds.forEach(function (id) {
        var e = entryOf(w, id);
        if (e && e.done) { done++; started = true; } else if (e && e.pos > 10) started = true;
      });
      if (done === episodeIds.length) return 'done';
      return started ? 'progress' : 'none';
    }
    var known = IPTV.newcontent && IPTV.newcontent.knownEpisodes(seriesId);
    if (known && known.length) return watch.seriesStatus(seriesId, known);
    var sk = ckFor(seriesId), pre = sk ? 'e:' + sk.slice(2) + ':' : null;
    var any = Object.keys(w).some(function (k) {
      var e = w[k];
      return (e.seriesId === seriesId || (pre && e.ck && e.ck.indexOf(pre) === 0)) && (e.done || e.pos > 10);
    });
    return any ? 'progress' : 'none';
  };

  watch.mark = function (itemId, done, meta) {
    var w = all(), e = w[itemId] || { pos: 0 };
    e.done = !!done;
    if (!done) e.pos = 0;
    else if (e.dur) e.pos = e.dur;
    e.updated = Date.now();
    setMeta(e, itemId, meta);
    w[itemId] = e; // gardée même « non vue » (pos 0) : la synchronisation propage ainsi le retrait
    save(w);
    if (done && IPTV.newcontent) IPTV.newcontent.onEpisodesMarked([itemId]);
    IPTV.bus.emit('watch:changed', itemId);
  };

  watch.markMany = function (episodes, done) {
    var w = all(), now = Date.now();
    episodes.forEach(function (ep) {
      var e = w[ep.id] || { pos: 0 };
      e.done = !!done; e.pos = done ? (e.dur || 0) : 0; e.updated = now;
      e.kind = 'episode'; e.seriesId = ep.seriesId; e.season = ep.season; e.episode = ep.episode; e.name = ep.name;
      setMeta(e, ep.id, null);
      w[ep.id] = e;
    });
    save(w);
    var sids = {};
    episodes.forEach(function (ep) { if (ep.seriesId) sids[ep.seriesId] = true; });
    if (IPTV.newcontent) {
      Object.keys(sids).forEach(function (s) { IPTV.newcontent.ensureBaseline(s); });
      if (done) IPTV.newcontent.onEpisodesMarked(episodes.map(function (ep) { return ep.id; }));
    }
    IPTV.bus.emit('watch:changed', null);
  };

  // Entrées de la plus récente à la plus ancienne ; une seule par œuvre (toutes playlists confondues)
  function entries(w) {
    var seenCk = {};
    return Object.keys(w).map(function (id) { var e = w[id]; e.itemId = id; return e; })
      .sort(function (a, b) { return ts(b.updated) - ts(a.updated); })
      .filter(function (e) {
        if (!e.ck) return true;
        if (seenCk[e.ck]) return false;
        seenCk[e.ck] = true;
        return true;
      })
      .map(translate);
  }

  /** « Reprendre la lecture » : films/épisodes en cours, plus récent d'abord ; une série une seule fois */
  watch.continueList = function () {
    var seen = {}, out = [];
    entries(all())
      .filter(function (e) { return !e.done && e.pos > 10 && e.kind !== 'live'; })
      .forEach(function (e) {
        if (e.seriesId) { if (seen[e.seriesId]) return; seen[e.seriesId] = true; }
        out.push(e);
      });
    return out;
  };

  /**
   * Séries à continuer : dernier épisode regardé terminé et un épisode suivant pas encore vu disponible.
   * (Un épisode en cours est déjà dans continueList.) Plus récentes d'abord.
   * Retour : [{seriesId, itemId (épisode suivant), updated, next: true, pos: 0}]
   */
  watch.upNext = function () {
    var C = IPTV.catalog, w = all(), ws = watch.watchedSeries(), out = [];
    if (!C) return out;
    Object.keys(ws).sort(function (a, b) { return ws[b] - ws[a]; }).forEach(function (sid) {
      var s = C.byId(sid);
      if (!s) return;
      var ids = IPTV.newcontent && IPTV.newcontent.knownEpisodes(sid);
      if ((!ids || !ids.length) && s._episodes) {
        ids = s._episodes.slice().sort(function (a, b) { return a.season - b.season || a.episode - b.episode; })
          .map(function (e) { return e.id; });
      }
      if (!ids || !ids.length) return;
      var last = -1, i, e;
      for (i = 0; i < ids.length; i++) { e = entryOf(w, ids[i]); if (e && (e.done || e.pos > 10)) last = i; }
      if (last < 0) return;
      e = entryOf(w, ids[last]);
      if (e && !e.done) return; // épisode en cours : déjà dans « Reprendre »
      for (i = last + 1; i < ids.length; i++) {
        e = entryOf(w, ids[i]);
        if (!e || !e.done) { out.push({ seriesId: sid, itemId: ids[i], updated: ws[sid], next: true, pos: 0, done: false }); break; }
      }
    });
    return out;
  };

  watch.history = function () {
    return entries(all()).filter(function (e) { return e.done || e.pos > 10; });
  };

  // Séries regardées (au moins un épisode commencé) : {seriesId: lastUpdated}
  watch.watchedSeries = function () {
    var out = {};
    entries(all()).forEach(function (e) {
      if (e.seriesId && (e.done || e.pos > 10)) out[e.seriesId] = Math.max(out[e.seriesId] || 0, e.updated || 0);
    });
    return out;
  };

  /*
   * Anciennes entrées sans clé de contenu : complétées quand leur playlist est affichée
   * (tous les profils ; sans événement, rien ne change à l'écran).
   */
  watch.backfillKeys = function () {
    var C = IPTV.catalog, store = IPTV.store;
    if (!C || !C.contentKey) return 0;
    var n = 0;
    (P.list() || []).forEach(function (p) {
      var key = P.key('watch', p.id), w = store.get(key, null), changed = false;
      if (!w) return;
      Object.keys(w).forEach(function (id) {
        var e = w[id];
        if (e.ck || e.kind === 'live') return;
        var k = C.contentKey(id) || (e.kind ? C.contentKey(e) : '');
        if (k) { e.ck = k; changed = true; n++; }
      });
      if (changed) store.set(key, w);
    });
    if (n) ver++;
    return n;
  };
  // Hors du chemin de démarrage : quelques secondes après le chargement
  var bfTimer = null;
  IPTV.bus.on('catalog:updated', function () { clearTimeout(bfTimer); bfTimer = setTimeout(watch.backfillKeys, 3000); });
  IPTV.bus.on('watch:changed', function () { ver++; }); // écritures externes (synchronisation)

  watch.lastChannel = function () { return P.data('lastChannel', null); };
  watch.setLastChannel = function (id) { P.setData('lastChannel', id); };
  watch.prevChannel = function () { return P.data('prevChannel', null); };
  watch.setPrevChannel = function (id) { P.setData('prevChannel', id); };

  IPTV.watch = watch;
})(window.IPTV);
