(function (IPTV) {
  'use strict';
  var t = function (k, v) { return IPTV.i18n.t(k, v); };
  var ui, opts = {};

  var app = {};

  // Adresse GitHub Pages des fichiers publiés (vide en banc dev : chemins relatifs à /docs)
  app.remoteBase = function () {
    return opts.remoteBase || (window.SHELL && SHELL.remoteBase) || '';
  };

  app.demoUrl = function () {
    return app.remoteBase() + 'test/demo.m3u';
  };

  function needsSetup() {
    return !IPTV.profiles.parentPin.isSet() || !IPTV.catalog.sources().length;
  }

  function startData() {
    return IPTV.catalog.load().then(function () {
      IPTV.epg.load();
    }, function (e) {
      ui.toast(t('source.error', { msg: e.message || e }), 6000);
    });
  }

  // Rafraîchissement automatique (playlist + EPG) pendant que l'appli tourne
  function autoRefresh() {
    setInterval(function () {
      if (IPTV.player.isOpen()) return;
      IPTV.catalog.load().then(function () { IPTV.epg.load(); }, function () {});
    }, 30 * 60000);
    IPTV.bus.on('catalog:updated', function (d) {
      if (d && d.fresh && IPTV.profiles.current()) {
        IPTV.epg.load({ force: true });
        app.checkNewContent();
      }
    });
  }

  app.boot = function (o) {
    opts = o || {};
    ui = IPTV.ui;
    IPTV.store.migrate();
    IPTV.artwork.init(); // affiches de secours mémorisées (IndexedDB)
    IPTV.nav.register();
    ui.init(opts.root || document.getElementById('app'));
    if (opts.updated && opts.previous) ui.toast(t('update.applied', { version: opts.version }), 5000);
    if (opts.offline) ui.toast(t('offline'), 4000);
    autoRefresh();
    if (needsSetup()) { ui.reset('setup'); return; }
    startData().then(function () { app.showProfiles(); });
  };

  // Fin de la première configuration
  app.afterSetup = function () {
    startData().then(function () {
      if (!IPTV.profiles.list().length) ui.reset('profileEdit', { first: true });
      else app.showProfiles();
    });
  };

  app.showProfiles = function () {
    IPTV.profiles.select(null);
    ui.applyTheme();
    ui.reset('profiles');
  };

  app.leaveProfile = function () {
    if (IPTV.player.isOpen()) IPTV.player.stop();
    app.showProfiles();
  };

  app.enterProfile = function (id) {
    IPTV.profiles.select(id);
    ui.applyTheme();
    ui.reset('home');
    app.checkNewContent();
  };

  // Analyse des nouvelles saisons/épisodes puis pop-up groupée
  var popupOpen = false;
  app.checkNewContent = function () {
    var pid = IPTV.profiles.currentId();
    return IPTV.newcontent.scan().then(function () {
      if (IPTV.profiles.currentId() !== pid || popupOpen || IPTV.player.isOpen()) return;
      var pending = IPTV.newcontent.pending();
      if (!pending.length) return;
      IPTV.newcontent.markShown(pending);
      popupOpen = true;
      var single = pending.length === 1 ? pending[0] : null;
      function label(a) {
        return a.type === 'season' ? t('newSeason.one', { title: a.title, season: a.season }) : t('newEpisode.one', { title: a.title });
      }
      var p = single
        ? ui.popup({
            title: t(single.type === 'season' ? 'newSeason.title' : 'newEpisode.title'),
            body: label(single),
            buttons: [{ label: t('btn.watch'), value: single, primary: true }, { label: t('btn.later'), value: null }]
          })
        : ui.popup({
            title: t('newContent.title'),
            list: pending.map(function (a) {
              var s = IPTV.catalog.byId(a.seriesId);
              return { label: label(a), image: s && s.logo, value: a };
            }),
            buttons: [{ label: t('btn.later'), value: null }]
          });
      return p.then(function (a) {
        popupOpen = false;
        if (a && a.seriesId) app.watchAlert(a);
      });
    }, function (e) { console.warn('[newcontent]', e); });
  };

  // « Regarder » : lance le premier épisode nouveau (S X E1 pour une nouvelle saison)
  app.watchAlert = function (a) {
    ui.show('detail', { id: a.seriesId, season: a.season, episodeId: a.episodeId, autoplay: true });
  };

  /* ---------- Sauvegarde fichier (clé USB / Documents) ---------- */
  var BACKUP_NAME = 'iptv-sauvegarde.json';
  function fsDirs() { return ['removable_sda1', 'removable_sdb1', 'documents', 'downloads']; }

  app.exportToFile = function () {
    var data = IPTV.store.exportAll();
    if (!(window.tizen && tizen.filesystem)) {
      // Navigateur : téléchargement
      var a = document.createElement('a');
      a.href = 'data:application/json;charset=utf-8,' + encodeURIComponent(data);
      a.download = BACKUP_NAME; document.body.appendChild(a); a.click(); a.remove();
      return Promise.resolve('téléchargement');
    }
    var dirs = fsDirs();
    function tryDir(i) {
      if (i >= dirs.length) return Promise.reject(new Error('Aucun emplacement accessible'));
      return new Promise(function (resolve, reject) {
        try {
          var fh = tizen.filesystem.openFile(dirs[i] + '/' + BACKUP_NAME, 'w');
          fh.writeString(data);
          fh.close();
          resolve(dirs[i] + '/' + BACKUP_NAME);
        } catch (e) { reject(e); }
      }).catch(function () { return tryDir(i + 1); });
    }
    return tryDir(0);
  };

  app.importFromFile = function () {
    if (!(window.tizen && tizen.filesystem)) return Promise.reject(new Error('Indisponible dans le navigateur'));
    var dirs = fsDirs();
    function tryDir(i) {
      if (i >= dirs.length) return Promise.reject(new Error(BACKUP_NAME + ' introuvable'));
      return new Promise(function (resolve, reject) {
        try {
          var fh = tizen.filesystem.openFile(dirs[i] + '/' + BACKUP_NAME, 'r');
          var s = fh.readString();
          fh.close();
          resolve(s);
        } catch (e) { reject(e); }
      }).catch(function () { return tryDir(i + 1); });
    }
    return tryDir(0).then(function (s) {
      if (!IPTV.store.importAll(s)) throw new Error(t('settings.importError'));
      return true;
    });
  };

  IPTV.app = app;
  IPTV.boot = app.boot;
})(window.IPTV);
