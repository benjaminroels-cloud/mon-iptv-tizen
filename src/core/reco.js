(function (IPTV) {
  'use strict';
  var util = IPTV.util;

  /*
   * Moteur de recommandation local.
   * Profil de goût = somme pondérée des traits (genre, catégorie, acteur, réalisateur, décennie)
   * des contenus regardés. Poids : vu en entier ×2, favori ×1.5, style choisi ×1.5, récence (demi-vie 30 jours).
   * Score candidat = Σ goût(trait) normalisé + bonus note + petite nouveauté.
   */
  var DAY = 86400000;

  function traits(it) {
    var t = [];
    if (!it) return t;
    (it.genres || []).forEach(function (g) { t.push('g:' + util.norm(g)); });
    if (it.categoryId) t.push('c:' + it.categoryId);
    (it.cast || []).slice(0, 5).forEach(function (a) { t.push('a:' + util.norm(a)); });
    if (it.director) t.push('d:' + util.norm(it.director));
    if (it.year) t.push('y:' + Math.floor(it.year / 10));
    // Styles normalisés (« Mes goûts ») : relie les genres hétérogènes des playlists aux choix du profil
    if (IPTV.genres) IPTV.genres.match(it).forEach(function (id) { t.push('p:' + id); });
    return t;
  }

  function mainGenre(it) {
    return (it.genres && it.genres[0]) ? util.norm(it.genres[0]) : ('c:' + it.categoryId);
  }

  // Élément du catalogue correspondant à une entrée d'historique (épisode → sa série)
  function catalogItem(e) {
    var C = IPTV.catalog;
    if (e.seriesId) return C.byId(e.seriesId);
    return C.byId(e.itemId);
  }

  function pool() {
    var C = IPTV.catalog;
    return C.items('movie').concat(C.items('series'));
  }

  // Exclut ce qui est vu (film vu, série entièrement vue) ou en cours
  function seenSet() {
    var W = IPTV.watch, out = {};
    W.history().forEach(function (e) {
      if (e.seriesId) out[e.seriesId] = true; // série déjà commencée : pas une découverte
      else out[e.itemId] = true;
    });
    return out;
  }

  function taste() {
    var W = IPTV.watch, P = IPTV.profiles, t = {}, now = Date.now();
    function add(it, w) { traits(it).forEach(function (k) { t[k] = (t[k] || 0) + w; }); }
    var perItem = {};
    W.history().forEach(function (e) {
      var it = catalogItem(e);
      if (!it) return;
      var w = (e.done ? 2 : 1) * Math.pow(0.5, (now - (e.updated || now)) / (30 * DAY));
      perItem[it.id] = Math.max(perItem[it.id] || 0, w); // une série ne compte pas N fois
    });
    Object.keys(perItem).forEach(function (id) { add(IPTV.catalog.byId(id), perItem[id]); });
    P.favs().forEach(function (id) { add(IPTV.catalog.byId(id), 1.5); });
    // Styles choisis par le profil : comptent comme un favori dans ce style
    if (P.likes) P.likes().forEach(function (id) { t['p:' + id] = (t['p:' + id] || 0) + 1.5; });
    return t;
  }

  // Affinité pure (sans bonus note/nouveauté)
  function affinity(it, t) {
    var s = 0, tr = traits(it);
    tr.forEach(function (k) {
      var v = t[k] || 0;
      if (k[0] === 'c') v *= 0.6; else if (k[0] === 'a') v *= 0.5; else if (k[0] === 'y') v *= 0.3;
      s += v;
    });
    if (tr.length) s /= Math.sqrt(tr.length);
    return s;
  }

  function score(it, t) {
    var s = affinity(it, t);
    if (it.rating) s += it.rating / 20;         // note /10 → +0..0.5
    if (it.added) s += Math.max(0, 0.3 - (Date.now() - it.added) / (90 * DAY) * 0.3);
    return s;
  }

  // Diversité : pas plus de 3 titres d'affilée du même genre
  function diversify(list, n) {
    var out = [], rest = list.slice();
    while (out.length < n && rest.length) {
      var last = out.slice(-3).map(mainGenre);
      var blocked = last.length === 3 && last[0] === last[1] && last[1] === last[2] ? last[0] : null;
      var idx = 0;
      if (blocked) {
        idx = -1;
        for (var i = 0; i < rest.length; i++) if (mainGenre(rest[i]) !== blocked) { idx = i; break; }
        if (idx < 0) break; // plus que ce genre : on s'arrête plutôt que d'enfreindre la règle
      }
      out.push(rest.splice(idx, 1)[0]);
    }
    return out;
  }

  function fallback(n, exclude) {
    // Pas d'historique : mieux notés, puis ajoutés récemment
    var p = pool().filter(function (it) { return !exclude[it.id]; });
    var rated = p.filter(function (it) { return it.rating; }).sort(function (a, b) { return b.rating - a.rating; });
    var recent = p.filter(function (it) { return !it.rating; }).sort(function (a, b) { return (b.added || 0) - (a.added || 0); });
    return diversify(rated.concat(recent), n);
  }

  var reco = { _traits: traits, _taste: taste, _diversify: diversify };

  reco.recommended = function (n) {
    n = n || 20;
    var seen = seenSet(), t = taste();
    if (!Object.keys(t).length) return fallback(n, seen);
    // Seuls les titres nettement liés aux goûts sont « recommandés » : un lien faible (même décennie…) ne suffit pas.
    // Note et nouveauté multiplient l'affinité : elles départagent sans pouvoir faire passer un titre hors goûts.
    var cands = pool().filter(function (it) { return !seen[it.id]; })
      .map(function (it) { return { it: it, a: affinity(it, t) }; });
    var maxA = cands.reduce(function (m, x) { return Math.max(m, x.a); }, 0);
    var scored = cands.filter(function (x) { return x.a > 0 && x.a >= maxA * 0.2; })
      .map(function (x) { x.s = x.a * (1 + (score(x.it, t) - x.a)); return x; })
      .sort(function (a, b) { return b.s - a.s; })
      .map(function (x) { return x.it; });
    var out = diversify(scored, n);
    if (out.length >= n) return out;
    // Complément (mieux notés / récents) seulement s'il manque des titres
    var have = {};
    out.forEach(function (it) { have[it.id] = true; });
    Object.keys(seen).forEach(function (k) { have[k] = true; });
    var extra = pool().filter(function (it) { return !have[it.id]; })
      .sort(function (a, b) { return (b.rating || 0) - (a.rating || 0) || (b.added || 0) - (a.added || 0); });
    return diversify(out.concat(extra), n);
  };

  // 2 ou 3 rangées « Parce que vous avez regardé X » basées sur les derniers contenus
  reco.becauseYouWatched = function (maxRows) {
    maxRows = maxRows || 3;
    var seen = seenSet(), rows = [], used = {};
    var recent = [], ids = {};
    IPTV.watch.history().forEach(function (e) {
      var it = catalogItem(e);
      if (it && !ids[it.id]) { ids[it.id] = true; recent.push(it); }
    });
    var candidates = pool().filter(function (it) { return !seen[it.id]; });
    for (var i = 0; i < recent.length && rows.length < maxRows; i++) {
      var src = recent[i], t = {};
      traits(src).forEach(function (k) { t[k] = 1; });
      var items = candidates.filter(function (it) { return !used[it.id] && it.id !== src.id; })
        .map(function (it) { return { it: it, a: affinity(it, t), s: score(it, t) }; })
        .filter(function (x) { return x.a > 0.35; }) // au moins un trait en commun significatif
        .sort(function (a, b) { return b.s - a.s; })
        .slice(0, 20).map(function (x) { return x.it; });
      if (items.length >= 3) {
        items.forEach(function (it) { used[it.id] = true; });
        rows.push({ title: src.name, source: src, items: items });
      }
    }
    return rows;
  };

  reco.recentlyAdded = function (n) {
    return pool().filter(function (it) { return it.added; })
      .sort(function (a, b) { return b.added - a.added; }).slice(0, n || 30);
  };

  IPTV.reco = reco;
})(window.IPTV);
