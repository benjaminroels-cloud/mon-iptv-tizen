(function (IPTV) {
  'use strict';

  /*
   * « Top 10 du moment » : tendances de la semaine (TMDB, si une clé est saisie) croisées avec la playlist.
   * Seuls les titres présents dans le catalogue (et visibles pour le profil) sont gardés, dans l'ordre TMDB.
   * Liste TMDB mémorisée 12 h (clé cache.trending, effacée sans risque) ; le croisement est refait à chaque appel.
   */
  var TTL = 12 * 3600000;
  var trending = {};
  var busy = null;

  function cache() { return IPTV.store.get('cache.trending', null); }

  // Titre TMDB → élément du catalogue (même titre, français ou original ; année à ±1 si connue des deux côtés)
  trending.match = function (list, items) {
    var C = IPTV.catalog, idx = {}, out = [], used = {};
    items.forEach(function (it) {
      var k = C.titleKey(it.name);
      if (k) (idx[k] || (idx[k] = [])).push(it);
    });
    list.forEach(function (x) {
      var cands = (idx[C.titleKey(x.title)] || []).concat(x.original ? idx[C.titleKey(x.original)] || [] : []);
      for (var i = 0; i < cands.length; i++) {
        var it = cands[i], y = C.yearOf(it);
        if (used[it.id]) continue;
        if (x.year && y && Math.abs(x.year - y) > 1) continue;
        used[it.id] = true;
        out.push(it);
        break;
      }
    });
    return out;
  };

  // Top n du moment pour 'series' ou 'movie' (synchrone, depuis la liste mémorisée)
  // Croisement mémorisé (liste TMDB, profil) : le refaire à chaque rendu de l'accueil parcourait tout le catalogue
  var memo = {};
  trending.top = function (kind, n) {
    var c = cache(), list = c && c[kind];
    if (!list || !list.length) return [];
    var pid = IPTV.profiles && IPTV.profiles.currentId ? IPTV.profiles.currentId() : '';
    var key = c.t + '|' + pid + '|' + (n || 10), m = memo[kind];
    if (m && m.key === key) return m.items;
    var items = trending.match(list, IPTV.catalog.items(kind)).slice(0, n || 10);
    memo[kind] = { key: key, items: items };
    return items;
  };
  trending.reset = function () { memo = {}; };
  if (IPTV.bus) IPTV.bus.on('catalog:updated', trending.reset);

  // Met à jour la liste TMDB si elle a plus de 12 h ; émet 'trending:updated' quand elle change
  trending.refresh = function (force) {
    var c = cache();
    if (!IPTV.artwork || !IPTV.artwork.hasTmdb()) return Promise.resolve(false);
    if (!force && c && Date.now() - c.t < TTL) return Promise.resolve(false);
    if (busy) return busy;
    busy = Promise.all([IPTV.artwork.trending('series'), IPTV.artwork.trending('movie')]).then(function (r) {
      busy = null;
      if (!r[0].length && !r[1].length) return false;
      IPTV.store.set('cache.trending', { t: Date.now(), series: r[0], movie: r[1] });
      IPTV.bus.emit('trending:updated');
      return true;
    }, function () { busy = null; return false; });
    return busy;
  };

  IPTV.trending = trending;
})(window.IPTV);
