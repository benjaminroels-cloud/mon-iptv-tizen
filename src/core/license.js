(function (IPTV) {
  'use strict';
  /*
   * Licence de la version publique (APK construit avec android\build.ps1 -Public → window.SHELL_EDITION = 'public').
   * Les autres installations (TV Samsung, Chromecast de la maison) ne sont jamais concernées.
   * Essai de TRIAL_DAYS jours, puis achat par QR code (Worker server/license + Stripe) : la TV interroge /status.
   * Clés lic.* : propres à l'appareil, exclues des sauvegardes et transferts (store.exportAll/importAll).
   */
  var store = IPTV.store, util = IPTV.util;
  var BASE = window.LICENSE_BASE || 'https://moniptv-licence.mesapps.workers.dev'; // LICENSE_BASE : banc de dev
  var TRIAL_DAYS = 7, DAY = 86400000;
  var ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sans 0/O/1/I : lisible sur la TV

  var license = { TRIAL_DAYS: TRIAL_DAYS };

  license.required = function () {
    if (window.SHELL_EDITION === 'public') return true; // @PUBLIC_FORCE@ (publish-public.js : remplacé par « return true; » dans le code publié)
    return typeof location !== 'undefined' && /[?&]public\b/.test(location.search || ''); // ?public : banc de dev
  };

  // Code de cet appareil (créé au premier lancement)
  license.code = function () {
    var c = store.get('lic.code', '');
    if (!/^[A-Z2-9]{8}$/.test(c)) {
      c = '';
      for (var i = 0; i < 8; i++) c += ALPHA.charAt(Math.floor(Math.random() * ALPHA.length));
      store.set('lic.code', c);
    }
    return c;
  };

  license.paid = function () { return store.get('lic.paid', false) === true; };
  license.recoveryKey = function () { return String(store.get('lic.rk', '') || ''); };

  // Heure de référence : jamais en arrière de la plus grande heure déjà vue (reculer l'horloge ne rallonge pas l'essai),
  // corrigée par l'écart mesuré avec le serveur (license.initTrial)
  function clock(now) {
    now = (now || Date.now()) + Number(store.get('lic.skew', 0));
    var max = Number(store.get('lic.maxNow', 0));
    if (now < max) now = max; else store.set('lic.maxNow', now);
    return now;
  }

  // Début de l'essai donné par le serveur pour cet appareil (effacer les données ou réinstaller ne le relance pas). Hors ligne : date locale.
  license.initTrial = function () {
    var h = '';
    try { if (window.AndroidApp && AndroidApp.deviceId) h = String(AndroidApp.deviceId() || ''); } catch (e) { /* pas d'identifiant */ }
    if (!/^[0-9a-f]{64}$/.test(h)) return Promise.resolve(false);
    return util.fetchJSON(BASE + '/trial?d=' + license.code() + '&h=' + h + '&t=' + Date.now(), 8000).then(function (r) {
      if (!r || !r.start || !r.now) return false;
      store.set('lic.start', r.start);
      store.set('lic.skew', r.now - Date.now());
      return true;
    });
  };

  // Jours d'essai restants (0 = terminé) ; démarre au premier appel
  license.trialLeft = function (now) {
    now = clock(now);
    var s = Number(store.get('lic.start', 0));
    if (!s) { s = now; store.set('lic.start', s); }
    return Math.max(0, Math.min(TRIAL_DAYS, Math.ceil((s + TRIAL_DAYS * DAY - now) / DAY)));
  };

  license.blocked = function () { return license.required() && !license.paid() && license.trialLeft() <= 0; };

  license.buyUrl = function () { return BASE + '/buy?d=' + license.code(); };
  license.qrUrl = function () { return BASE + '/qr?d=' + license.code(); };

  // Demande au serveur si l'achat est fait ; true si débloqué
  license.check = function () {
    return util.fetchJSON(BASE + '/status?d=' + license.code() + '&t=' + Date.now(), 15000).then(function (r) {
      if (r && r.paid) { store.set('lic.paid', true); if (r.rk) store.set('lic.rk', r.rk); }
      return license.paid();
    });
  };

  // Licence déjà active : revérifiée au démarrage. Récupérer l'achat sur un 3e appareil retire la licence du plus ancien
  // côté serveur ; sans cette vérification, l'ancien restait débloqué pour toujours. Seul un « non » explicite du serveur
  // la retire (hors ligne ou erreur serveur : on garde), et l'effet vaut au lancement suivant.
  license.verify = function () {
    return util.fetchJSON(BASE + '/status?d=' + license.code() + '&t=' + Date.now(), 15000).then(function (r) {
      if (r && r.paid === false && !r.error) store.del('lic.paid');
      else if (r && r.paid && r.rk) store.set('lic.rk', r.rk);
      return license.paid();
    });
  };

  // Réinstallation : récupère l'achat avec l'e-mail donné au paiement
  license.restore = function (email, key) {
    return new Promise(function (resolve, reject) {
      var x = new XMLHttpRequest(); // POST : l'e-mail ne passe pas dans l'adresse
      x.open('POST', BASE + '/restore?d=' + license.code(), true);
      x.timeout = 15000;
      x.setRequestHeader('Content-Type', 'text/plain;charset=UTF-8');
      x.onload = function () {
        var r = null;
        try { r = JSON.parse(x.responseText); } catch (e) { /* réponse invalide */ }
        if (r && r.paid) { store.set('lic.paid', true); if (r.rk) store.set('lic.rk', r.rk); }
        resolve(license.paid());
      };
      x.onerror = x.ontimeout = function () { reject(new Error('réseau')); };
      x.send(JSON.stringify({ email: String(email || '').trim(), key: String(key || '').trim() }));
    });
  };

  IPTV.license = license;
})(window.IPTV);
