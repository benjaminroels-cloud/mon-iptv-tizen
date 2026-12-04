(function (IPTV) {
  'use strict';
  var P = IPTV.profiles;

  /*
   * Détection des nouvelles saisons / nouveaux épisodes, par profil.
   * seriesState[seriesId] = {seasons:[n], counts:{n:nbEpisodes}, ids:[episodeId], checked}
   *   → dernier état connu de la série pour ce profil (référence de comparaison).
   * alerts = [{key, seriesId, title, type:'season'|'episode', season, episodeId, newIds:[], created}]
   *   → une alerte reste active (ruban) jusqu'au lancement d'un des nouveaux épisodes.
   */
  function states() { return P.data('seriesState', {}) || {}; }
  function saveStates(s) { P.setData('seriesState', s); }
  function getAlerts() { return P.data('alerts', []) || []; }
  function saveAlerts(a) { P.setData('alerts', a); }

  function snapshot(info) {
    var st = { seasons: [], counts: {}, ids: [], checked: Date.now() };
    info.seasons.forEach(function (s) {
      if (!s.episodes.length) return;
      st.seasons.push(s.num);
      st.counts[s.num] = s.episodes.length;
      s.episodes.forEach(function (e) { st.ids.push(e.id); });
    });
    return st;
  }

  // Compare l'état mémorisé avec l'info actuelle → alerte éventuelle
  function compare(series, old, info) {
    var known = {};
    old.ids.forEach(function (id) { known[id] = true; });
    var maxOld = old.seasons.length ? Math.max.apply(null, old.seasons) : 0;
    var newSeason = null, newEps = [];
    info.seasons.forEach(function (s) {
      if (!s.episodes.length) return;
      var fresh = s.episodes.filter(function (e) { return !known[e.id]; });
      if (old.seasons.indexOf(s.num) < 0 && s.num > maxOld) {
        if (!newSeason) newSeason = s;
      } else if (fresh.length) {
        // Repli si les ids changent côté serveur : on compare aussi le nombre d'épisodes
        if ((old.counts[s.num] || 0) < s.episodes.length) newEps = newEps.concat(fresh);
      }
    });
    if (newSeason) {
      return { key: series.id + ':s' + newSeason.num, seriesId: series.id, title: series.name, type: 'season',
        season: newSeason.num, episodeId: newSeason.episodes[0].id, newIds: newSeason.episodes.map(function (e) { return e.id; }), created: Date.now() };
    }
    if (newEps.length) {
      newEps.sort(function (a, b) { return a.season - b.season || a.episode - b.episode; });
      return { key: series.id + ':e' + newEps[0].id, seriesId: series.id, title: series.name, type: 'episode',
        season: newEps[0].season, episodeId: newEps[0].id, newIds: newEps.map(function (e) { return e.id; }), created: Date.now() };
    }
    return null;
  }

  // Exécute fn sur la liste avec au plus n appels réseau simultanés
  function pool(list, n, fn) {
    var i = 0;
    function worker() {
      if (i >= list.length) return Promise.resolve();
      var x = list[i++];
      return Promise.resolve().then(function () { return fn(x); }).catch(function () {}).then(worker);
    }
    var ws = [];
    for (var k = 0; k < n; k++) ws.push(worker());
    return Promise.all(ws);
  }

  var newcontent = {};

  /**
   * Analyse les séries regardées par le profil courant. Ajoute les alertes et met à jour la référence.
   * Retour : nouvelles alertes créées pendant ce scan.
   */
  newcontent.scan = function (opts) {
    opts = opts || {};
    var pid = P.currentId();
    if (!pid) return Promise.resolve([]);
    var watched = IPTV.watch.watchedSeries();
    var ids = Object.keys(watched).filter(function (id) { return IPTV.catalog.byId(id); })
      .sort(function (a, b) { return watched[b] - watched[a]; }).slice(0, opts.max || 40);
    var created = [];
    return pool(ids, 3, function (id) {
      var series = IPTV.catalog.byId(id);
      return IPTV.catalog.seriesInfo(id, { force: true }).then(function (info) {
        if (P.currentId() !== pid) return; // profil changé entre-temps
        var st = states(), old = st[id], snap = snapshot(info);
        if (old) {
          var alert = compare(series, old, info);
          if (alert) {
            var alerts = getAlerts();
            if (!alerts.some(function (a) { return a.key === alert.key; })) { alerts.push(alert); created.push(alert); saveAlerts(alerts); }
          }
        }
        st[id] = snap;
        saveStates(st);
      });
    }).then(function () {
      if (created.length) IPTV.bus.emit('newcontent:changed');
      return created;
    });
  };

  newcontent.alerts = function () { return getAlerts(); };

  // Alertes pas encore montrées en pop-up
  newcontent.pending = function () {
    var shown = P.data('alertsShown', []) || [];
    return getAlerts().filter(function (a) { return shown.indexOf(a.key) < 0; });
  };
  newcontent.markShown = function (alerts) {
    var shown = P.data('alertsShown', []) || [];
    alerts.forEach(function (a) { if (shown.indexOf(a.key) < 0) shown.push(a.key); });
    P.setData('alertsShown', shown.slice(-200));
  };

  /**
   * Saisons pas encore commencées alors que la dernière saison regardée est terminée
   * (ex. saisons 1-2 vues, saison 3 jamais lancée → [3]). Calculé sur la référence mémorisée,
   * donc sans appel réseau ; indépendant des alertes (rattrape une saison déjà présente au 1er visionnage).
   */
  newcontent.unseenSeasons = function (seriesId) {
    var s = states()[seriesId];
    if (!s || !s.seasons.length) return [];
    var w = IPTV.watch, bySeason = {}, k = 0;
    // s.ids suit l'ordre de s.seasons (cf. snapshot), s.counts donne la taille de chaque saison
    s.seasons.forEach(function (n) {
      bySeason[n] = s.ids.slice(k, k + (s.counts[n] || 0));
      k += s.counts[n] || 0;
    });
    var last = null;
    s.seasons.forEach(function (n) {
      if (bySeason[n].some(function (id) { return w.status(id) !== 'none'; }) && (last === null || n > last)) last = n;
    });
    if (last === null || !bySeason[last].length) return [];
    if (!bySeason[last].every(function (id) { return w.status(id) === 'done'; })) return [];
    return s.seasons.filter(function (n) { return n > last && bySeason[n].length; }).sort(function (a, b) { return a - b; });
  };

  newcontent.ribbon = function (seriesId) {
    var a = getAlerts().filter(function (x) { return x.seriesId === seriesId; });
    if (a.some(function (x) { return x.type === 'season'; }) || newcontent.unseenSeasons(seriesId).length) return 'season';
    return a.length ? 'episode' : null;
  };

  // Ruban d'une saison donnée (pour l'écran détail)
  newcontent.seasonRibbon = function (seriesId, season) {
    var a = getAlerts().filter(function (x) { return x.seriesId === seriesId && x.season === season; })[0];
    if (a) return a.type;
    return newcontent.unseenSeasons(seriesId).indexOf(season) >= 0 ? 'season' : null;
  };

  newcontent.isNewEpisode = function (episodeId) {
    return getAlerts().some(function (a) { return a.newIds && a.newIds.indexOf(episodeId) >= 0; });
  };

  // Liste des ids d'épisodes connus (pour le badge V d'une série sans recharger ses infos)
  newcontent.knownEpisodes = function (seriesId) {
    var s = states()[seriesId];
    return s ? s.ids : null;
  };

  // Appelé par le lecteur au lancement d'un épisode
  newcontent.onEpisodeStarted = function (seriesId, season, episodeId) {
    var alerts = getAlerts(), before = alerts.length;
    alerts = alerts.filter(function (a) {
      // Lancer un des nouveaux épisodes (pour une saison : n'importe lequel de la nouvelle saison) lève l'alerte
      return a.seriesId !== seriesId || a.newIds.indexOf(episodeId) < 0;
    });
    if (alerts.length !== before) { saveAlerts(alerts); IPTV.bus.emit('newcontent:changed'); }
    newcontent.ensureBaseline(seriesId);
  };

  // Épisodes marqués « vus » à la main (épisode, saison, série) : les alertes qui les concernent sont levées
  newcontent.onEpisodesMarked = function (episodeIds) {
    var set = {};
    (episodeIds || []).forEach(function (id) { set[id] = true; });
    var alerts = getAlerts(), before = alerts.length;
    alerts = alerts.filter(function (a) { return !(a.newIds || []).some(function (id) { return set[id]; }); });
    if (alerts.length !== before) { saveAlerts(alerts); IPTV.bus.emit('newcontent:changed'); }
  };

  // Première fois qu'on regarde (ou marque) cette série : on mémorise la référence
  newcontent.ensureBaseline = function (seriesId) {
    if (seriesId && !states()[seriesId]) {
      IPTV.catalog.seriesInfo(seriesId).then(function (info) {
        var st = states();
        if (!st[seriesId]) { st[seriesId] = snapshot(info); saveStates(st); IPTV.bus.emit('watch:changed', null); }
      }, function () {});
    }
  };

  newcontent._snapshot = snapshot;
  IPTV.newcontent = newcontent;
})(window.IPTV);
