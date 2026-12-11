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

  /* ---------- Canal Test (docs/beta/) ----------
   * Si activé dans Paramètres, la version publiée télécharge docs/beta/app.js + app.css et lui passe la main
   * avant tout démarrage (aucun écouteur n'est encore posé). Échec ou hors ligne → version publiée.
   * Même stockage : la version de test ne doit jamais changer le schéma sans migration.
   */
  var BETA_KEY = 'shell.beta';
  app.betaWanted = function () { try { return localStorage.getItem(BETA_KEY) === '1'; } catch (e) { return false; } };
  app.setBeta = function (on) { try { if (on) localStorage.setItem(BETA_KEY, '1'); else localStorage.removeItem(BETA_KEY); } catch (e) { /* ignore */ } };

  function loadBeta(o) {
    var base = o.remoteBase || (window.SHELL && SHELL.remoteBase) || '';
    var q = '?t=' + Date.now();
    return Promise.all([IPTV.util.fetchText(base + 'beta/app.js' + q, 20000), IPTV.util.fetchText(base + 'beta/app.css' + q, 20000)]).then(function (r) {
      if (!/IPTV\.BETA = true/.test(r[0])) throw new Error('pas une version de test');
      // Remplace le style de la version publiée (injecté par la coquille) puis le code
      Array.prototype.forEach.call(document.querySelectorAll('head style'), function (s) {
        if (s.textContent.indexOf('/* ---- ') >= 0) s.parentNode.removeChild(s);
      });
      var st = document.createElement('style');
      st.textContent = r[1];
      document.head.appendChild(st);
      window.IPTV = {};
      var sc = document.createElement('script');
      sc.text = r[0] + '\n//# sourceURL=beta-app.js';
      document.body.appendChild(sc);
      window.IPTV.boot(Object.assign({}, o, { beta: true, version: window.IPTV.VERSION }));
    });
  }

  app.boot = function (o) {
    o = o || {};
    // Démarrage « hors ligne » (souvent un réseau lent) : on tente quand même la version de test, repli sur la publiée
    if (!o.beta && !IPTV.BETA && app.betaWanted()) {
      var stable = IPTV;
      loadBeta(o).catch(function (e) {
        console.warn('[beta]', e);
        window.IPTV = stable;
        stable.app._boot(o);
        stable.ui.toast(stable.i18n.t('beta.failed'), 5000);
      });
      return;
    }
    app._boot(o);
  };

  app._boot = function (o) {
    opts = o || {};
    ui = IPTV.ui;
    IPTV.store.migrate();
    IPTV.artwork.init(); // affiches de secours mémorisées (IndexedDB)
    IPTV.nav.register();
    ui.init(opts.root || document.getElementById('app'));
    introStart();
    if (IPTV.xmas) IPTV.xmas.init(); // mode Noël (seasonal/christmas.js)
    if (opts.updated && opts.previous) ui.toast(t('update.applied', { version: opts.version }), 5000);
    // « Hors ligne » de la coquille = réseau lent au démarrage (> 4 s) le plus souvent : message seulement si vraiment injoignable
    if (opts.offline) {
      IPTV.util.fetchText(app.remoteBase() + 'version.json?t=' + Date.now(), 15000).then(null, function () { ui.toast(t('offline'), 4000); });
    }
    autoRefresh();
    // Version publique : essai gratuit puis licence (jamais sur les TV de la maison, cf. core/license.js)
    var L = IPTV.license;
    if (L.required() && !L.paid()) {
      // Début de l'essai fixé par le serveur (par appareil) avant de compter les jours ; injoignable : date locale
      var afterTrial = function () {
        var left = L.trialLeft();
        if (left <= 0) { ui.reset('license', { onDone: continueBoot }); introEnd(false); return; }
        L.check().then(null, function () { /* hors ligne : on réessaiera */ });
        ui.toast(t('lic.trialToast', { n: left }), 5000);
        continueBoot();
      };
      L.initTrial().then(afterTrial, afterTrial);
      return;
    } else if (L.required()) L.verify().then(null, function () { /* hors ligne : licence gardée */ });
    continueBoot();
  };

  function continueBoot() {
    if (needsSetup()) { ui.reset('setup'); introEnd(false); return; }
    try { IPTV.sync.start(); } catch (e) { console.warn('[sync]', e); } // synchronisation avec l'autre TV (si activée) ; ne bloque jamais l'accueil
    // Profils affichés tout de suite ; le catalogue se charge pendant le choix du profil
    var ready = false;
    dataReady = startData().then(function () { ready = true; });
    dataReady.isDone = function () { return ready; };
    app.showProfiles();
    introEnd(true);
  }

  /* ---------- Ouverture « cinéma » ----------
   * Un calque reprend le logo de l'écran de chargement au même endroit (jamais d'écran vide). Quand les profils sont prêts :
   * reflet sur le logo + halo, puis le logo fonce vers l'écran et le traverse ; derrière, l'écran des profils arrive
   * en recul de caméra et les profils surgissent en cascade (CSS .intro.play / .prof-screen.intro-in).
   */
  var intro = null;
  function introStart() {
    if (intro || !ui.root) return;
    var el = IPTV.util.el;
    var img = el('img', { src: 'logo.png', alt: '' }); // logo de la coquille, déjà en mémoire
    img.addEventListener('error', function () { img.src = app.remoteBase() + 'logo.png'; });
    intro = el('div.intro', {}, [el('div.intro-bg'), el('div.intro-glow'), el('div.intro-logo', {}, [img, el('div.intro-shine')])]);
    ui.root.appendChild(intro);
  }
  // toProfiles : séquence complète vers l'écran des profils ; sinon simple fondu
  function introEnd(toProfiles) {
    var box = intro;
    if (!box) return;
    intro = null;
    var scr = toProfiles && ui.current() && ui.current().el;
    if (scr && !scr.classList.contains('prof-screen')) scr = null;
    if (scr) scr.classList.add('intro-in');
    requestAnimationFrame(function () { requestAnimationFrame(function () { box.classList.add(scr ? 'play' : 'out'); }); });
    setTimeout(function () {
      if (box.parentNode) box.parentNode.removeChild(box);
      if (scr) scr.classList.remove('intro-in');
    }, scr ? 2300 : 500);
  }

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

  var dataReady = null;
  /* Entrée dans un profil. Renvoie une promesse tenue quand l'accueil est affiché (dessiné).
   * o.quiet : pas de fenêtre « Chargement » (la transition du choix du profil affiche sa propre attente). */
  app.enterProfile = function (id, o) {
    o = o || {};
    // Catalogue encore en chargement (démarrage) : on l'attend avant l'accueil
    if (dataReady && !dataReady.isDone()) {
      var ld = o.quiet ? null : ui.loading(t('source.loading'));
      return dataReady.then(function () { if (ld) ld.close(); return app.enterProfile(id, o); });
    }
    IPTV.profiles.select(id);
    ui.applyTheme();
    ui.reset('home');
    // Arrivée sur l'accueil après le choix du profil (CSS .arrive)
    var cur = ui.current(), home = cur && cur.el;
    if (home) { home.classList.add('arrive'); setTimeout(function () { home.classList.remove('arrive'); }, 1500); }
    app.checkNewContent();
    return new Promise(function (resolve) { requestAnimationFrame(function () { requestAnimationFrame(resolve); }); });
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

  /* ---------- Quitter l'appli ----------
   * Retour sur un écran racine (focus déjà dans le menu) : depuis l'accueil → confirmation puis fermeture ;
   * depuis un autre écran du menu → retour à l'accueil.
   */
  var quitOpen = false;
  app.quit = function () {
    try { tizen.application.getCurrentApplication().exit(); } catch (e) { console.warn('[app] fermeture', e); }
  };
  IPTV.bus.on('ui:exit', function () {
    if (quitOpen) return;
    var cur = ui && ui.current();
    if (cur && cur.name !== 'home' && IPTV.profiles.current()) { ui.show('home', null, { replace: true }); return; }
    quitOpen = true;
    ui.popup({
      title: t('quit.title'), body: t('quit.body'),
      buttons: [{ label: t('quit.yes'), value: true, primary: true }, { label: t('btn.cancel'), value: null }]
    }).then(function (ok) { quitOpen = false; if (ok) app.quit(); });
  });

  /* ---------- Transfert entre TV du réseau local ----------
   * L'envoi marche partout (XHR) ; la réception seulement sur Google TV (serveur de la coquille Android, port 8790).
   * Une réception n'est acceptée que si l'écran « Recevoir » est ouvert (app.receiver), puis après confirmation.
   */
  app.TRANSFER_PORT = 8790;
  app.canReceive = function () { return !!(window.AndroidApp && AndroidApp.setReceiving); };
  app.sendTransfer = function (ip) {
    var data = IPTV.store.exportAll();
    return new Promise(function (resolve, reject) {
      var x = new XMLHttpRequest();
      x.open('POST', 'http://' + ip + ':' + app.TRANSFER_PORT + '/transfer', true);
      x.timeout = 20000;
      x.setRequestHeader('Content-Type', 'text/plain;charset=UTF-8'); // pas de pré-vérification CORS
      x.onload = function () {
        if (x.status === 200) resolve();
        else reject(new Error(x.status === 409 ? t('transfer.unreachable', { ip: ip }) : 'HTTP ' + x.status));
      };
      x.onerror = function () { reject(new Error(t('transfer.unreachable', { ip: ip }))); };
      x.ontimeout = function () { reject(new Error(t('transfer.unreachable', { ip: ip }))); };
      x.send(data);
    });
  };
  var receiver = null; // { onData(str, from) } posé par l'écran « Recevoir »
  app.setReceiver = function (r) {
    receiver = r || null;
    try { if (window.AndroidApp && AndroidApp.setReceiving) AndroidApp.setReceiving(!!receiver); } catch (e) { /* ancienne coquille */ }
  };
  window.__transfer = function (str, from) {
    var r = receiver;
    if (r && typeof r.onData === 'function') r.onData(String(str || ''), String(from || ''));
  };

  IPTV.app = app;
  IPTV.boot = app.boot;
})(window.IPTV);
