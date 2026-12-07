(function (IPTV) {
  'use strict';
  var util = IPTV.util;

  /*
   * Affiches de secours pour les films/séries sans image (ou avec une image cassée).
   * 1. Xtream : affiche de la fiche détaillée (get_vod_info / get_series_info).
   * 2. TMDB (si une clé est saisie dans Paramètres, settings.tmdbKey) : recherche titre + année.
   * Résultats mémorisés dans IndexedDB (clé « artwork ») : {itemId: {u: url|'', t: date}}.
   * Un échec est retenté après 7 jours.
   */
  var RETRY_MS = 7 * 86400000;
  var TMDB_IMG = 'https://image.tmdb.org/t/p/w342';
  var map = null, loading = null, queue = [], active = 0, pending = {};

  function settings() { return IPTV.store.get('settings', {}) || {}; }

  function load() {
    if (map) return Promise.resolve(map);
    if (!loading) {
      loading = IPTV.catalog.idb.get('artwork').then(function (m) { map = m || {}; return map; }, function () { map = {}; return map; });
    }
    return loading;
  }
  var save = util.debounce(function () { if (map) IPTV.catalog.idb.set('artwork', map); }, 2000);

  // « FR | Le Titre (2019) 4K MULTI » → {title: 'Le Titre', year: 2019}
  function clean(name) {
    var s = String(name || ''), year;
    var ym = s.match(/[([]\s*((?:19|20)\d{2})\s*[)\]]/) || s.match(/\s-\s*((?:19|20)\d{2})\s*$/);
    if (ym) year = +ym[1];
    s = s.replace(/^\s*[|[(]?\s*[A-Z]{2,3}\s*[|\])]\s*[-:]?\s*/, '')      // FR | , [FR] , |FR|
      .replace(/^\s*[A-Z]{2,3}\s*[-:]\s+/, '')                            // FR - , VF :
      .replace(/[([]\s*(?:19|20)\d{2}\s*[)\]]/g, '')
      .replace(/\b(4K|UHD|FHD|HD|SD|HEVC|H265|MULTI|VOSTFR|VF|VFF|VO|FRENCH|TRUEFRENCH|1080p|720p|2160p)\b/gi, '')
      .replace(/\s-\s*(?:19|20)\d{2}\s*$/, '')
      .replace(/[|_]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
    return { title: s, year: year };
  }

  function getJSON(url, bearer) {
    return new Promise(function (resolve, reject) {
      var x = new XMLHttpRequest();
      x.open('GET', url, true);
      x.timeout = 15000;
      if (bearer) x.setRequestHeader('Authorization', 'Bearer ' + bearer);
      x.onload = function () {
        if (x.status >= 200 && x.status < 300) { try { resolve(JSON.parse(x.responseText)); } catch (e) { reject(e); } } else reject(new Error('HTTP ' + x.status));
      };
      x.onerror = x.ontimeout = function () { reject(new Error('Réseau')); };
      x.send();
    });
  }

  // Clé v3 (32 caractères) en paramètre, jeton v4 (long) en en-tête
  // Version publique (vendue) : jamais TMDB (usage commercial interdit sans licence TMDB)
  function tmdbKey() { return IPTV.license && IPTV.license.required() ? '' : (settings().tmdbKey || '').trim(); }
  function tmdbGet(path, query) {
    var key = tmdbKey();
    if (!key) return Promise.reject(new Error('pas de clé'));
    var v4 = key.length > 40;
    return getJSON('https://api.themoviedb.org/3/' + path + '?' + query + (v4 ? '' : '&api_key=' + encodeURIComponent(key)), v4 ? key : null);
  }

  // Recherche titre (+ année) → meilleur résultat TMDB (avec affiche de préférence)
  function tmdbSearch(item) {
    if (!tmdbKey()) return Promise.resolve(null);
    var c = clean(item.name);
    if (!c.title) return Promise.resolve(null);
    var tv = item.kind === 'series', year = item.year || c.year;
    var q = 'query=' + encodeURIComponent(c.title) + '&language=fr-FR&include_adult=false' +
      (year ? (tv ? '&first_air_date_year=' : '&year=') + year : '');
    return tmdbGet('search/' + (tv ? 'tv' : 'movie'), q).then(function (r) {
      var res = r.results || [];
      return res.filter(function (x) { return x.poster_path; })[0] || res[0] || null;
    });
  }

  function tmdb(item) {
    return tmdbSearch(item).then(function (hit) { return hit && hit.poster_path ? TMDB_IMG + hit.poster_path : null; });
  }

  // Résumé français + bande-annonce YouTube (fr, sinon en) depuis TMDB
  function tmdbDetails(item) {
    return tmdbSearch(item).then(function (hit) {
      if (!hit) return null;
      var tv = item.kind === 'series';
      return tmdbGet((tv ? 'tv/' : 'movie/') + hit.id, 'language=fr-FR&append_to_response=videos&include_video_language=fr,en,null')
        .then(function (d) {
          var vids = ((d.videos && d.videos.results) || []).filter(function (v) { return v.site === 'YouTube' && /Trailer|Teaser/.test(v.type); });
          vids.sort(function (a, b) {
            return (b.iso_639_1 === 'fr') - (a.iso_639_1 === 'fr') || (b.type === 'Trailer') - (a.type === 'Trailer');
          });
          return { plot: d.overview || hit.overview || '', trailer: vids.length ? vids[0].key : '' };
        });
    });
  }

  function xtream(item, bad) {
    var C = IPTV.catalog, src = C.sources().filter(function (s) { return s.id === item.sourceId; })[0];
    if (!src || src.type !== 'xtream' || !item.streamId) return Promise.resolve(null);
    var p = item.kind === 'series' ? C.seriesInfo(item.id).then(function () { return C.byId(item.id); }) : C.vodInfo(item.id);
    return p.then(function (it) {
      var u = it && it.poster;
      return u && u !== bad ? u : null;
    }, function () { return null; });
  }

  function find(item, bad) {
    return xtream(item, bad).then(function (u) { return u || tmdb(item); }).catch(function () { return null; });
  }

  function pump() {
    while (active < 2 && queue.length) {
      var job = queue.shift();
      active++;
      (function (job) {
        find(job.item, job.bad).then(function (u) {
          var e = map[job.item.id] || (map[job.item.id] = {});
          e.u = u || ''; e.t = Date.now();
          save();
          job.done.forEach(function (fn) { fn(u || null); });
        }).then(function () {
          delete pending[job.item.id];
          active--;
          pump();
        });
      })(job);
    }
  }

  var artwork = { _clean: clean };

  // URL déjà trouvée (synchrone) ; null si rien de connu
  artwork.cached = function (item) {
    var e = map && item && map[item.id];
    return e && e.u ? e.u : null;
  };

  /**
   * Cherche une affiche pour item (films/séries). bad = URL qui a échoué (à ne pas reproposer).
   * cb(url|null) est appelé une fois.
   */
  artwork.request = function (item, cb, bad) {
    cb = cb || function () {};
    if (!item || (item.kind !== 'movie' && item.kind !== 'series')) { cb(null); return; }
    load().then(function () {
      var e = map[item.id];
      if (e && e.u && e.u !== bad) { cb(e.u); return; }
      if (e && e.u === '' && Date.now() - e.t < RETRY_MS) { cb(null); return; }
      if (pending[item.id]) { pending[item.id].done.push(cb); return; }
      var job = { item: item, bad: bad, done: [cb] };
      pending[item.id] = job;
      queue.push(job);
      pump();
    });
  };

  /**
   * Résumé et bande-annonce d'un film/série : serveur Xtream d'abord, TMDB en complément (si clé).
   * Résout {plot, trailer} (trailer = identifiant YouTube, '' si aucun). Complète aussi item.plot / item.trailer.
   */
  artwork.details = function (item) {
    if (!item || (item.kind !== 'movie' && item.kind !== 'series')) return Promise.resolve({ plot: '', trailer: '' });
    var C = IPTV.catalog;
    var base = item.kind === 'series'
      ? C.seriesInfo(item.id).then(function () { return C.byId(item.id) || item; }, function () { return item; })
      : C.vodInfo(item.id).catch(function () { return item; });
    return Promise.all([base, load()]).then(function (r) {
      var it = r[0] || item;
      var res = { plot: it.plot || '', trailer: it.trailer || '' };
      if (res.plot && res.trailer) return res;
      var e = map[item.id] || {};
      if (e.d && Date.now() - e.d.t < RETRY_MS) {
        return { plot: res.plot || e.d.p || '', trailer: res.trailer || e.d.v || '' };
      }
      return tmdbDetails(it).then(function (d) {
        d = d || { plot: '', trailer: '' };
        map[item.id] = e;
        e.d = { p: d.plot, v: d.trailer, t: Date.now() };
        save();
        return { plot: res.plot || d.plot, trailer: res.trailer || d.trailer };
      }, function () { return res; });
    }).then(function (res) {
      if (res.plot && !item.plot) item.plot = res.plot;
      if (res.trailer && !item.trailer) item.trailer = res.trailer;
      return res;
    });
  };

  // Après saisie d'une clé TMDB : on retente les échecs (affiches et fiches)
  artwork.forgetFailures = function () {
    return load().then(function () {
      Object.keys(map).forEach(function (k) {
        var e = map[k];
        if (e.d && !e.d.p && !e.d.v) delete e.d;
        if (e.u === '') { delete e.u; delete e.t; }
        if (!e.u && !e.d) delete map[k];
      });
      save();
    });
  };

  /**
   * Résumés et images des épisodes d'une saison (TMDB, si clé) : {numéro d'épisode: {plot, img}}.
   * Complète ce que le serveur Xtream ne fournit pas (souvent ni résumé ni image propre à l'épisode).
   * Mémorisé avec les affiches ; {} sans clé ou si la série est introuvable.
   */
  var TMDB_STILL = 'https://image.tmdb.org/t/p/w300';
  artwork.hasTmdb = function () { return !!tmdbKey(); };
  artwork.season = function (series, num) {
    if (!series || !tmdbKey()) return Promise.resolve({});
    return load().then(function () {
      var e = map[series.id] || {}, k = 's' + num;
      if (e[k] && Date.now() - e[k].t < RETRY_MS) return e[k].e;
      function get(lang, id) {
        return tmdbGet('tv/' + id + '/season/' + num, 'language=' + lang).then(function (d) { return d.episodes || []; });
      }
      return tmdbSearch(Object.assign({}, series, { kind: 'series' })).then(function (hit) {
        if (!hit) return [];
        return get('fr-FR', hit.id).then(function (eps) {
          // Pas de résumé français : résumés anglais plutôt que rien
          if (eps.length && !eps.some(function (x) { return x.overview; })) {
            return get('en-US', hit.id).then(function (en) {
              var o = {};
              en.forEach(function (x) { o[x.episode_number] = x.overview; });
              eps.forEach(function (x) { x.overview = o[x.episode_number] || ''; });
              return eps;
            }, function () { return eps; });
          }
          return eps;
        });
      }).then(function (eps) {
        var out = {};
        eps.forEach(function (x) { out[x.episode_number] = { plot: x.overview || '', img: x.still_path ? TMDB_STILL + x.still_path : '' }; });
        map[series.id] = e;
        e[k] = { e: out, t: Date.now() };
        save();
        return out;
      }, function () { return {}; });
    });
  };

  // Tendances de la semaine (TMDB) : [{title, original, year}] du plus regardé au moins regardé ; [] sans clé
  artwork.trending = function (kind) {
    var tv = kind === 'series';
    function page(p) {
      return tmdbGet('trending/' + (tv ? 'tv' : 'movie') + '/week', 'language=fr-FR&page=' + p)
        .then(function (r) { return r.results || []; }, function () { return []; });
    }
    if (!tmdbKey()) return Promise.resolve([]);
    return Promise.all([page(1), page(2), page(3)]).then(function (r) {
      return r[0].concat(r[1], r[2]).map(function (x) {
        var d = x.first_air_date || x.release_date || '';
        return { title: x.name || x.title || '', original: x.original_name || x.original_title || '', year: +d.slice(0, 4) || 0 };
      });
    });
  };

  artwork.init = load;
  IPTV.artwork = artwork;
})(window.IPTV);
