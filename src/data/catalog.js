(function (IPTV) {
  'use strict';
  var util = IPTV.util, store = IPTV.store, bus = IPTV.bus;

  // Cache du catalogue dans IndexedDB (les catalogues Xtream dépassent souvent le quota localStorage).
  // Ce cache est reconstructible : aucune migration nécessaire.
  var idb = {
    db: null,
    open: function () {
      if (idb.db) return Promise.resolve(idb.db);
      return new Promise(function (resolve) {
        try {
          var rq = indexedDB.open('iptv-cache', 1);
          rq.onupgradeneeded = function () { rq.result.createObjectStore('kv'); };
          rq.onsuccess = function () { idb.db = rq.result; resolve(idb.db); };
          rq.onerror = function () { resolve(null); };
          rq.onblocked = function () { resolve(null); };
          setTimeout(function () { resolve(null); }, 15000); // base qui ne répond pas : sans cache
        } catch (e) { resolve(null); }
      });
    },
    get: function (k) {
      return idb.open().then(function (db) {
        if (!db) return undefined;
        return new Promise(function (resolve) {
          setTimeout(function () { resolve(undefined); }, 30000);
          try {
            var rq = db.transaction('kv', 'readonly').objectStore('kv').get(k);
            rq.onsuccess = function () { resolve(rq.result); };
            rq.onerror = function () { resolve(undefined); };
          } catch (e) { resolve(undefined); }
        });
      });
    },
    set: function (k, v) {
      return idb.open().then(function (db) {
        if (!db) return false;
        return new Promise(function (resolve) {
          // Catalogue trop gros pour le quota de la TV : la transaction est annulée (abort, pas error).
          // Sans réponse, on n'attend pas plus de 30 s : le cache est facultatif, le catalogue est déjà en mémoire.
          var done = false;
          function end(ok) { if (!done) { done = true; clearTimeout(tm); resolve(ok); } }
          var tm = setTimeout(function () { console.warn('[catalog] cache IndexedDB : délai dépassé'); end(false); }, 30000);
          try {
            var tx = db.transaction('kv', 'readwrite');
            tx.objectStore('kv').put(v, k);
            tx.oncomplete = function () { end(true); };
            tx.onerror = function () { end(false); };
            tx.onabort = function () { console.warn('[catalog] cache IndexedDB annulé', tx.error); end(false); };
          } catch (e) { end(false); }
        });
      });
    }
  };

  var data = { live: [], movie: [], series: [], categories: [], epgUrls: [], loadedAt: 0 };
  var byId = {};
  var seriesCache = {};
  var loading = null;
  var liveView = []; // chaînes affichées : data.live regroupé par qualité (IPTV.channels), sinon data.live

  function index() {
    byId = {};
    ['live', 'movie', 'series'].forEach(function (k) { data[k].forEach(function (it) { byId[it.id] = it; }); });
    ckIndex = null; ckMemo = {}; // index des clés construit à la première demande (démarrage plus rapide)
    data.series.forEach(function (it) { if (it._episodes) regEpisodes(it._episodes); });
    data.live.sort(function (a, b) { return (a.num || 0) - (b.num || 0); });
    var C = IPTV.channels, on = !!(C && C.enabled());
    liveView = on ? C.group(data.live) : data.live;
    // Les ids des versions regroupées (favoris, dernière chaîne…) désignent le groupe
    liveView.forEach(function (g) {
      byId[g.id] = g;
      if (g.variants) g.variants.forEach(function (v) { byId[v.id] = g; });
    });
    // Regroupement désactivé : les ids de groupe déjà mémorisés (« g:… ») restent valables → version choisie
    if (C && !on) {
      C.group(data.live, true).forEach(function (g) { if (g.variants && !byId[g.id]) byId[g.id] = C.pick(g); });
    }
  }

  /*
   * Clé de contenu : le même film / la même série / le même épisode dans deux playlists différentes
   * (ids différents) a la même clé → « vu », reprise et recommandations suivent d'une playlist à l'autre.
   * Titre sans préfixe pays, qualité, année ni langue : « FR - Le Lapin (2008) VOSTFR 4K » → « lelapin ».
   */
  var LANG = /\b(VOSTFR|VOST|VF|VFF|VFQ|VO|TRUEFRENCH|FRENCH|MULTI|SUBFRENCH|DUAL)\b/gi;
  function titleKey(name) {
    var s = String(name || '');
    var noYear = s.replace(/[([]\s*(19|20)\d{2}\s*[)\]]|\s[-–]\s*(19|20)\d{2}\s*$|\s(19|20)\d{2}\s*$/g, ' ').replace(LANG, ' ');
    var C = IPTV.channels, k = C ? C._parse(noYear).key : '';
    return k || util.norm(s).replace(/[^a-z0-9]/g, '');
  }
  var ckIndex = null, epReg = {};
  function regEpisodes(eps) {
    (eps || []).forEach(function (e) { if (e && e.id) epReg[e.id] = { seriesId: e.seriesId, season: e.season, episode: e.episode }; });
  }
  // it : élément du catalogue, épisode, ou méta de suivi {kind, seriesId, season, episode, name}
  function contentKey(it) {
    if (!it) return '';
    var t;
    if (it.kind === 'movie') return (t = titleKey(it.name)) ? 'm:' + t : '';
    if (it.kind === 'series') return (t = titleKey(it.name)) ? 's:' + t : '';
    // Chaîne : nom sans pays ni qualité (« FR| TF1 FHD » = « TF1 HD ») ; une version regroupée = son groupe
    if (it.kind === 'live') return IPTV.channels && (t = IPTV.channels._parse(it.name).key) ? 'l:' + t : '';
    if (it.seriesId && it.season !== undefined && it.episode !== undefined) {
      var s = byId[it.seriesId];
      return s && (t = titleKey(s.name)) ? 'e:' + t + ':' + (+it.season || 0) + ':' + (+it.episode || 0) : '';
    }
    return '';
  }
  function list(kind) { return kind === 'live' ? liveView : data[kind]; }
  function cats(it) { return it.categoryIds || [it.categoryId]; }

  function settings() { return store.get('settings', {}) || {}; }

  var catalog = { idb: idb };

  catalog.titleKey = titleKey;
  /** Clé de contenu d'un id (film, série, épisode connu) ou d'un objet */
  var ckMemo = {}; // id -> clé (vidé à chaque réindexation)
  catalog.contentKey = function (x) {
    if (typeof x !== 'string') return contentKey(x);
    if (ckMemo[x] !== undefined) return ckMemo[x];
    var k = contentKey(byId[x] || (epReg[x] ? { seriesId: epReg[x].seriesId, season: epReg[x].season, episode: epReg[x].episode } : null));
    if (k || byId[x]) ckMemo[x] = k; // épisode pas encore connu : on réessaiera
    return k;
  };
  /** Film / série de la playlist affichée ayant cette clé */
  /** Saison / numéro d'un épisode déjà connu (séries ouvertes ou M3U) : {seriesId, season, episode} */
  catalog.episodeInfo = function (id) { return epReg[id] || null; };
  catalog.byContentKey = function (ck) {
    if (!ckIndex) {
      ckIndex = {};
      data.movie.concat(data.series, liveView).forEach(function (it) { var k = contentKey(it); if (k && !ckIndex[k]) ckIndex[k] = it; });
    }
    return ckIndex[ck];
  };

  /** Autres copies du même film / de la même série dans la playlist affichée (ex. « FR » et « MULTI ») */
  // Année d'un film / d'une série : champ year, sinon « (1984) » dans le nom
  function yearOf(it) {
    var m = /[([]\s*((?:19|20)\d{2})\s*[)\]]|\s((?:19|20)\d{2})\s*$/.exec(String(it.name || ''));
    return +it.year || (m ? +(m[1] || m[2]) : 0);
  }
  catalog.yearOf = yearOf;
  catalog.copies = function (it) {
    var k = it && (it.kind === 'movie' || it.kind === 'series') ? contentKey(it) : '';
    if (!k) return [];
    // Même titre mais autre année (« Lucky Luke (1984) » ≠ « Lucky Luke (2026) ») : ce n'est pas une copie
    var y = yearOf(it);
    return data[it.kind].filter(function (x) {
      if (x === it || x.id === it.id || contentKey(x) !== k) return false;
      var yx = yearOf(x);
      return !y || !yx || Math.abs(y - yx) <= 1;
    });
  };

  // Réglage « regrouper les qualités » modifié : recalcul de la liste des chaînes
  catalog.regroup = function () { index(); bus.emit('catalog:updated', { fresh: false }); };

  catalog.sources = function () { return store.get('sources', []) || []; };
  catalog.saveSources = function (list) { store.set('sources', list); };

  /*
   * Une seule playlist affichée à la fois (les autres restent enregistrées, on bascule) : `enabled` vaut true
   * pour la playlist utilisée seulement. Anciennes données avec plusieurs playlists actives : la première gagne.
   */
  catalog.activeId = function () {
    var list = catalog.sources(), on = list.filter(function (s) { return s.enabled !== false; });
    return on.length ? on[0].id : (list[0] ? list[0].id : null);
  };
  catalog.active = function () {
    var id = catalog.activeId();
    return catalog.sources().filter(function (s) { return s.id === id; })[0] || null;
  };
  catalog.setActive = function (id) {
    var list = catalog.sources();
    if (!list.some(function (s) { return s.id === id; })) id = list[0] ? list[0].id : null;
    catalog.saveSources(list.map(function (s) { s.enabled = s.id === id; return s; }));
  };
  function normalizeActive() {
    var list = catalog.sources(), n = list.filter(function (s) { return s.enabled !== false; }).length;
    if (list.length && n !== 1) catalog.setActive(catalog.activeId());
  }

  function fetchSource(src) {
    if (src.type === 'xtream') return IPTV.xtream.load(src);
    return util.fetchText(src.url, 90000).then(function (t) { return IPTV.parsers.m3u(t, src.id); });
  }

  // Rafraîchit depuis le réseau toutes les sources actives
  catalog.refresh = function () {
    var srcs = catalog.sources().filter(function (s) { return s.enabled !== false; });
    return Promise.all(srcs.map(function (s) {
      return fetchSource(s).then(function (r) { return { src: s, r: r }; }, function (e) {
        console.warn('[catalog] source ' + s.name, e);
        return { src: s, err: e };
      });
    })).then(function (results) {
      var ok = results.filter(function (x) { return x.r; });
      if (!ok.length && srcs.length) throw (results[0] && results[0].err) || new Error('Aucune source');
      var nd = { live: [], movie: [], series: [], categories: [], epgUrls: [], loadedAt: Date.now() };
      // On garde les données en cache des sources en échec
      results.forEach(function (x) {
        if (x.r) {
          nd.live = nd.live.concat(x.r.live); nd.movie = nd.movie.concat(x.r.movies); nd.series = nd.series.concat(x.r.series);
          nd.categories = nd.categories.concat(x.r.categories);
          var epg = x.src.epgUrl || x.r.epgUrl;
          if (epg && x.src.url && !/^https?:/i.test(epg)) {
            try { epg = new URL(epg, x.src.url).href; } catch (e) { epg = null; }
          }
          if (epg) nd.epgUrls.push(epg);
        } else {
          ['live', 'movie', 'series', 'categories'].forEach(function (k) {
            nd[k] = nd[k].concat(data[k].filter(function (it) { return it.sourceId === x.src.id; }));
          });
          if (x.src.epgUrl) nd.epgUrls.push(x.src.epgUrl);
        }
      });
      data = nd;
      seriesCache = {};
      index();
      return idb.set('catalog', data).then(function () {
        bus.emit('catalog:updated', { fresh: true });
      });
    });
  };

  /**
   * Charge le catalogue : cache IndexedDB d'abord (démarrage rapide), puis réseau si
   * le cache a plus de refreshHours ou si opts.force. Résout dès que des données sont disponibles.
   */
  catalog.load = function (opts) {
    opts = opts || {};
    if (loading && !opts.force) return loading;
    normalizeActive();
    loading = idb.get('catalog').then(function (cached) {
      // Seulement la playlist utilisée (le cache peut contenir celle d'avant une bascule)
      var sids = catalog.sources().filter(function (s) { return s.enabled !== false; }).map(function (s) { return s.id; });
      if (cached && cached.live) {
        // Ne garder que les sources encore configurées
        ['live', 'movie', 'series', 'categories'].forEach(function (k) {
          cached[k] = (cached[k] || []).filter(function (it) { return sids.indexOf(it.sourceId) >= 0; });
        });
        data = cached; index();
        bus.emit('catalog:updated', { fresh: false });
      }
      var age = Date.now() - (data.loadedAt || 0);
      var stale = age > (settings().refreshHours || 6) * 3600000;
      var hasData = data.live.length + data.movie.length + data.series.length > 0;
      if (opts.force || !hasData) return catalog.refresh();
      if (stale) catalog.refresh().catch(function (e) { console.warn('[catalog] refresh', e); });
    });
    loading.then(function () { loading = null; }, function () { loading = null; });
    return loading;
  };

  catalog.live = function () { return liveView; };
  catalog.liveRaw = function () { return data.live; }; // toutes les versions (EPG)
  catalog.movies = function () { return data.movie; };
  catalog.series = function () { return data.series; };
  catalog.byId = function (id) { return byId[id]; };
  catalog.epgUrls = function () { return data.epgUrls.slice(); };
  catalog.loadedAt = function () { return data.loadedAt; };

  // Toutes les catégories d'un type, sans filtre (pour les Paramètres)
  catalog.allCategories = function (kind) {
    if (!kind) return data.categories.slice(); // tous types (noms de catégorie pour les styles et la langue)
    return data.categories.filter(function (c) { return c.kind === kind; });
  };

  // Catégories visibles pour le profil courant : masquage, ordre personnalisé, filtre Enfant
  catalog.categories = function (kind) {
    var s = settings(), hidden = (s.hiddenCats && s.hiddenCats[kind]) || [], order = (s.catOrder && s.catOrder[kind]) || [];
    var list = catalog.allCategories(kind).filter(function (c) { return hidden.indexOf(c.id) < 0; });
    if (IPTV.kids && IPTV.kids.active()) list = list.filter(function (c) { return IPTV.kids.allowed(c.id); });
    var counts = {};
    data[kind].forEach(function (it) { counts[it.categoryId] = (counts[it.categoryId] || 0) + 1; }); // versions comprises
    list = list.filter(function (c) { return counts[c.id]; });
    return list.sort(function (a, b) {
      var ia = order.indexOf(a.id), ib = order.indexOf(b.id);
      if (ia < 0) ia = 1e6; if (ib < 0) ib = 1e6;
      return ia - ib;
    });
  };

  // Éléments visibles (catégorie optionnelle), filtrés pour le profil courant
  catalog.items = function (kind, categoryId) {
    var vis = {};
    catalog.categories(kind).forEach(function (c) { vis[c.id] = true; });
    // Chaîne regroupée : présente dans chaque catégorie où figure une de ses versions
    return list(kind).filter(function (it) {
      var cs = cats(it);
      if (categoryId) return cs.indexOf(categoryId) >= 0 && vis[categoryId];
      return cs.some(function (c) { return vis[c]; });
    });
  };

  catalog.visible = function (item) {
    if (!item) return false;
    var kind = item.kind === 'episode' ? 'series' : item.kind;
    var cs = item.kind === 'episode' ? [(byId[item.seriesId] || {}).categoryId] : cats(item);
    return catalog.categories(kind).some(function (c) { return cs.indexOf(c.id) >= 0; });
  };

  function sourceOf(item) {
    return catalog.sources().filter(function (s) { return s.id === item.sourceId; })[0];
  }

  // Saisons/épisodes d'une série. Cache mémoire + IndexedDB.
  catalog.seriesInfo = function (id, opts) {
    var s = byId[id];
    if (!s) return Promise.reject(new Error('Série inconnue'));
    if (s._episodes) {
      return Promise.resolve(IPTV.parsers.seriesInfoFromEpisodes(id, s._episodes));
    }
    if (seriesCache[id] && !(opts && opts.force)) return Promise.resolve(seriesCache[id]);
    var src = sourceOf(s);
    if (!src) return Promise.reject(new Error('Source absente'));
    function reg(info) { (info.seasons || []).forEach(function (se) { regEpisodes(se.episodes); }); return info; }
    return IPTV.xtream.seriesInfo(src, s).then(reg).then(function (info) {
      seriesCache[id] = info;
      if (info.meta) Object.keys(info.meta).forEach(function (k) { if (info.meta[k] !== undefined && info.meta[k] !== '') s[k] = info.meta[k]; });
      idb.set('series.' + id, info);
      return info;
    }, function (e) {
      return idb.get('series.' + id).then(function (c) { if (c) { seriesCache[id] = reg(c); return c; } throw e; });
    });
  };

  // Métadonnées détaillées d'un film (Xtream get_vod_info), fusionnées dans l'item
  catalog.vodInfo = function (id) {
    var it = byId[id];
    if (!it) return Promise.reject(new Error('Film inconnu'));
    if (it._detailed || !it.streamId) return Promise.resolve(it);
    var src = sourceOf(it);
    if (!src || src.type !== 'xtream') return Promise.resolve(it);
    return IPTV.xtream.vodInfo(src, it).then(function (info) {
      Object.keys(info).forEach(function (k) {
        if (info[k] !== undefined && info[k] !== '' && !(Array.isArray(info[k]) && !info[k].length)) it[k] = info[k];
      });
      it._detailed = true;
      return it;
    }, function () { return it; });
  };

  // Recherche dans le catalogue visible (+ programmes EPG)
  catalog.search = function (q, limit) {
    q = util.norm(q);
    limit = limit || 60;
    var res = { live: [], movies: [], series: [], programs: [] };
    if (q.length < 2) return res;
    function match(list) {
      var starts = [], contains = [];
      list.forEach(function (it) {
        var n = it._n || (it._n = util.norm(it.name));
        var i = n.indexOf(q);
        if (i === 0) starts.push(it); else if (i > 0) contains.push(it);
      });
      return starts.concat(contains).slice(0, limit);
    }
    res.live = match(catalog.items('live'));
    res.movies = match(catalog.items('movie'));
    res.series = match(catalog.items('series'));
    if (IPTV.epg) {
      var visLive = {};
      res.live.concat(catalog.items('live')).forEach(function (c) { visLive[c.id] = true; });
      res.programs = IPTV.epg.search(q).filter(function (x) { return visLive[x.channel.id]; }).slice(0, limit);
    }
    return res;
  };

  // Test : injecter des données (utilisé par les tests Node)
  catalog._setData = function (d) { data = d; seriesCache = {}; index(); };

  IPTV.catalog = catalog;
})(window.IPTV);
