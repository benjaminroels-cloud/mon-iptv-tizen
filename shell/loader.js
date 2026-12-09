/*
 * Coquille : télécharge le code de l'application depuis GitHub Pages, le met en cache
 * (localStorage) et l'exécute. Hors ligne : utilise le dernier code en cache.
 * Ce fichier est installé sur la TV : le modifier impose une réinstallation.
 */
(function () {
  'use strict';
  var REMOTE_BASE = '__REMOTE_BASE__'; // ex. https://utilisateur.github.io/depot/ (remplacé par shell/package.ps1)
  var SHELL_VERSION = 1;
  var K = { ver: 'shell.code.v', js: 'shell.code.js', css: 'shell.code.css', sig: 'shell.code.sig' };
  var sigRefused = false; // le code téléchargé n'avait pas une signature valide : jamais exécuté

  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function set(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } }

  function fetchText(url, ms) {
    return new Promise(function (resolve, reject) {
      var x = new XMLHttpRequest();
      x.open('GET', url, true);
      x.timeout = ms;
      x.onload = function () { if (x.status >= 200 && x.status < 300) resolve(x.responseText); else reject(new Error('HTTP ' + x.status)); };
      x.onerror = function () { reject(new Error('réseau')); };
      x.ontimeout = function () { reject(new Error('délai')); };
      x.send();
    });
  }

  function message(title, sub) {
    var app = document.getElementById('app');
    app.innerHTML = '<div id="shell-msg"><div>' + title + '</div><div class="sub">' + (sub || '') + '</div></div>';
  }

  // Interroge version.json ; télécharge le nouveau code si la version a changé.
  // Résout {version, updated, previous} ; rejette si réseau indisponible.
  function update() {
    var t = Date.now();
    return fetchText(REMOTE_BASE + 'version.json?t=' + t, 8000).then(function (txt) {
      var v = JSON.parse(txt);
      var cur = get(K.ver);
      if (v.minShell && v.minShell > SHELL_VERSION) console.warn('[shell] cette version demande une coquille plus récente');
      // APK public : code signé obligatoire (AndroidApp.verifyCode) ; un cache sans signature vérifiée est retéléchargé
      var need = !!(window.AndroidApp && AndroidApp.requireSig && AndroidApp.requireSig());
      if (cur === v.version && get(K.js) && (!need || (v.sig && get(K.sig) === v.sig))) return { version: v.version, updated: false };
      var q = '?v=' + encodeURIComponent(v.version) + '&t=' + t;
      return Promise.all([
        fetchText(REMOTE_BASE + (v.js || 'app.js') + q, 30000),
        fetchText(REMOTE_BASE + (v.css || 'app.css') + q, 30000)
      ]).then(function (r) {
        if (need && !(v.sig && AndroidApp.verifyCode(String(v.version), r[0], r[1], String(v.sig)))) { sigRefused = true; throw new Error('signature'); }
        // Écrit le code avant la version : une écriture interrompue ne laisse pas une version incohérente
        if (!set(K.js, r[0]) || !set(K.css, r[1])) throw new Error('stockage plein');
        set(K.sig, need ? String(v.sig) : '');
        set(K.ver, v.version);
        return { version: v.version, updated: true, previous: cur };
      });
    });
  }

  var running = false;
  function run(info) {
    if (running) return;
    var js = get(K.js), css = get(K.css);
    if (!js) {
      if (sigRefused) message('Mise à jour refusée', 'Le code téléchargé n\'est pas authentique. Réinstallez l\'application depuis la page officielle.');
      else message('Connexion Internet requise au premier lancement', 'Vérifiez la connexion de la TV puis relancez l\'application.');
      return;
    }
    running = true;
    document.getElementById('app').innerHTML = '';
    var st = document.createElement('style');
    st.textContent = css || '';
    document.head.appendChild(st);
    window.IPTV = window.IPTV || {};
    try {
      var sc = document.createElement('script');
      sc.text = js + '\n//# sourceURL=app.js';
      document.body.appendChild(sc);
      window.IPTV.boot({
        version: get(K.ver), updated: !!info.updated, previous: info.previous || null, offline: !!info.offline,
        remoteBase: REMOTE_BASE, shellVersion: SHELL_VERSION, root: document.getElementById('app')
      });
    } catch (e) {
      // Code en cache corrompu : on l'efface pour forcer un nouveau téléchargement au prochain lancement
      console.error('[shell]', e);
      set(K.ver, '');
      message('Erreur au démarrage', String(e && e.message || e) + ' — relancez l\'application.');
    }
  }

  window.SHELL = {
    version: SHELL_VERSION,
    shellVersion: SHELL_VERSION,
    remoteBase: REMOTE_BASE,
    // Bouton « Rechercher une mise à jour » : recharge l'appli si une nouvelle version est trouvée
    checkUpdate: function () {
      return update().then(function (r) {
        if (r.updated) setTimeout(function () { location.reload(); }, 1500);
        return r;
      });
    }
  };

  // Retour : sortir de l'appli si aucun écran ne consomme la touche (géré par l'appli) ;
  // filet de sécurité tant que l'appli n'est pas chargée.
  document.addEventListener('keydown', function (e) {
    if (!running && e.keyCode === 10009) { try { tizen.application.getCurrentApplication().exit(); } catch (x) { /* rien */ } }
  });

  var hasCache = !!get(K.js);
  // Avec un cache : on ne fait pas attendre plus de 4 s si le réseau est lent
  var fallback = hasCache ? setTimeout(function () { run({ offline: true }); }, 4000) : null;
  update().then(function (r) {
    clearTimeout(fallback);
    if (running && r.updated) {
      // Le cache a démarré pendant le téléchargement : la nouvelle version servira au prochain lancement
      return;
    }
    run(r);
  }, function (e) {
    clearTimeout(fallback);
    console.warn('[shell] hors ligne', e);
    run({ offline: true });
  });
})();
