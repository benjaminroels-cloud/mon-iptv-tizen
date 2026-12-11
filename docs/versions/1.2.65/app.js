/* IPTV 1.2.65 — généré par build.js, ne pas éditer */
window.IPTV = window.IPTV || {};
IPTV.VERSION = "1.2.65";

/* ---- core/util.js ---- */
(function (IPTV) {
  'use strict';
  var util = {};

  // el('div.card#x', {attr}, [children|text])
  util.el = function (sel, attrs, children) {
    var m = sel.match(/^([a-z0-9]+)?((?:[.#][\w-]+)*)$/i) || [];
    var node = document.createElement(m[1] || 'div');
    (m[2] || '').replace(/([.#])([\w-]+)/g, function (_, t, v) {
      if (t === '.') node.classList.add(v); else node.id = v;
    });
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v === undefined || v === null || v === false) return;
        if (k === 'text') node.textContent = v;
        else if (k === 'html') node.innerHTML = v;
        else if (k === 'style' && typeof v === 'object') Object.assign(node.style, v);
        else if (k.indexOf('on') === 0 && typeof v === 'function') node.addEventListener(k.slice(2), v);
        else node.setAttribute(k, v === true ? '' : v);
      });
    }
    if (children !== undefined) {
      (Array.isArray(children) ? children : [children]).forEach(function (c) {
        if (c === null || c === undefined || c === false) return;
        node.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
      });
    }
    return node;
  };

  util.norm = function (s) {
    return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
  };

  util.uid = function () {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  };

  util.hash = function (s) {
    var h = 5381;
    s = String(s);
    for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36);
  };

  util.pad = function (n) { return (n < 10 ? '0' : '') + n; };

  // secondes → "1:02:03" ou "2:03"
  util.fmtTime = function (sec) {
    sec = Math.max(0, Math.floor(sec || 0));
    var h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    return (h ? h + ':' + util.pad(m) : m) + ':' + util.pad(s);
  };

  // ms → "20:45"
  util.fmtClock = function (ms) {
    var d = new Date(ms);
    return util.pad(d.getHours()) + ':' + util.pad(d.getMinutes());
  };

  util.fetchText = function (url, ms) {
    return new Promise(function (resolve, reject) {
      var x = new XMLHttpRequest();
      x.open('GET', url, true);
      x.timeout = ms || 30000;
      x.onload = function () {
        if (x.status >= 200 && x.status < 300) resolve(x.responseText);
        else reject(new Error('HTTP ' + x.status));
      };
      x.onerror = function () { reject(new Error('Réseau')); };
      x.ontimeout = function () { reject(new Error('Délai dépassé')); };
      x.send();
    });
  };

  util.fetchJSON = function (url, ms) {
    return util.fetchText(url, ms).then(function (t) { return JSON.parse(t); });
  };

  util.debounce = function (fn, ms) {
    var t;
    return function () {
      var a = arguments, self = this;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(self, a); }, ms);
    };
  };

  IPTV.util = util;
})(window.IPTV);


/* ---- core/bus.js ---- */
(function (IPTV) {
  'use strict';
  var handlers = {};
  IPTV.bus = {
    on: function (evt, fn) { (handlers[evt] = handlers[evt] || []).push(fn); },
    off: function (evt, fn) {
      handlers[evt] = (handlers[evt] || []).filter(function (h) { return h !== fn; });
    },
    emit: function (evt, data) {
      (handlers[evt] || []).slice().forEach(function (h) {
        try { h(data); } catch (e) { console.error('[bus] ' + evt, e); }
      });
    }
  };
})(window.IPTV);


/* ---- core/store.js ---- */
(function (IPTV) {
  'use strict';
  // Stockage versionné. Règle : les clés hors "iptv.cache.*" sont des données utilisateur.
  // Tout changement de format → SCHEMA_VERSION + 1 et MIGRATIONS[nouvelle version].
  var PREFIX = 'iptv.';
  var SCHEMA_VERSION = 2;
  var mem = {}; // repli si localStorage plein ou indisponible

  function raw(k) {
    try { return localStorage.getItem(PREFIX + k); } catch (e) { return null; }
  }

  var store = {
    SCHEMA_VERSION: SCHEMA_VERSION,

    get: function (key, def) {
      if (Object.prototype.hasOwnProperty.call(mem, key)) return mem[key];
      var v = raw(key);
      if (v === null || v === undefined) return def;
      try { return JSON.parse(v); } catch (e) { return def; }
    },

    set: function (key, val) {
      try {
        localStorage.setItem(PREFIX + key, JSON.stringify(val));
        delete mem[key];
        return true;
      } catch (e) {
        // Quota : on libère d'abord le cache reconstructible, puis on réessaie
        if (key.indexOf('cache.') !== 0) {
          store.clearCache();
          try { localStorage.setItem(PREFIX + key, JSON.stringify(val)); delete mem[key]; return true; } catch (e2) { /* repli */ }
        }
        console.warn('[store] repli mémoire pour', key, e);
        mem[key] = val;
        return false;
      }
    },

    del: function (key) {
      delete mem[key];
      try { localStorage.removeItem(PREFIX + key); } catch (e) { /* rien */ }
    },

    keys: function () {
      var out = [];
      try {
        for (var i = 0; i < localStorage.length; i++) {
          var k = localStorage.key(i);
          if (k && k.indexOf(PREFIX) === 0) out.push(k.slice(PREFIX.length));
        }
      } catch (e) { /* rien */ }
      Object.keys(mem).forEach(function (k) { if (out.indexOf(k) < 0) out.push(k); });
      return out;
    },

    clearCache: function () {
      store.keys().forEach(function (k) { if (k.indexOf('cache.') === 0) store.del(k); });
    },

    // Migre de la version stockée vers SCHEMA_VERSION. Idempotent.
    migrate: function () {
      var cur = store.get('schema', 0);
      if (cur === SCHEMA_VERSION) return;
      if (cur > SCHEMA_VERSION) {
        // Données plus récentes que le code (retour arrière) : on ne touche à rien.
        console.warn('[store] schéma ' + cur + ' > code ' + SCHEMA_VERSION);
        return;
      }
      if (cur > 0) store.set('backup.v' + cur, store.exportAll());
      for (var v = cur + 1; v <= SCHEMA_VERSION; v++) {
        if (MIGRATIONS[v]) MIGRATIONS[v]();
        store.set('schema', v);
      }
    },

    // Sauvegarde : toutes les données utilisateur (pas le cache, pas les anciennes sauvegardes)
    exportAll: function () {
      var data = {};
      store.keys().forEach(function (k) {
        // lic.* : licence propre à cet appareil, jamais copiée sur une autre TV
        if (k.indexOf('cache.') === 0 || k.indexOf('backup.') === 0 || k.indexOf('lic.') === 0) return;
        data[k] = store.get(k);
      });
      return JSON.stringify({ app: 'iptv-tizen', schema: store.get('schema', SCHEMA_VERSION), at: Date.now(), data: data });
    },

    importAll: function (str) {
      var obj;
      try { obj = JSON.parse(str); } catch (e) { return false; }
      if (!obj || obj.app !== 'iptv-tizen' || !obj.data) return false;
      store.set('backup.beforeImport', store.exportAll());
      Object.keys(obj.data).forEach(function (k) {
        if (k === 'schema' || k.indexOf('lic.') === 0) return;
        store.set(k, obj.data[k]);
      });
      // La sauvegarde peut venir d'un schéma plus ancien : on rejoue les migrations
      store.set('schema', obj.schema || 1);
      store.migrate();
      return true;
    }
  };

  // MIGRATIONS[n] transforme le schéma n-1 en n.
  var MIGRATIONS = {
    1: function () {
      // Création initiale : valeurs par défaut sans écraser l'existant
      if (store.get('profiles') === undefined) store.set('profiles', []);
      if (store.get('sources') === undefined) store.set('sources', []);
      if (store.get('settings') === undefined) {
        store.set('settings', { hiddenCats: {}, catOrder: {}, kidCats: null, refreshHours: 6, aspect: 'auto' });
      }
    },
    2: function () {
      // Goûts du profil (styles choisis) + rafraîchissement automatique 1 fois par jour
      var list = store.get('profiles', []) || [];
      list.forEach(function (p) { if (!Array.isArray(p.likes)) p.likes = []; });
      store.set('profiles', list);
      var s = store.get('settings', {}) || {};
      if (!s.refreshHours || s.refreshHours === 6) s.refreshHours = 24;
      store.set('settings', s);
    }
  };
  store.MIGRATIONS = MIGRATIONS;

  IPTV.store = store;
})(window.IPTV);


/* ---- ui/strings.js ---- */
(function (IPTV) {
  'use strict';

  var strings = {
    'app.name': 'Mon IPTV',
    'update.applied': 'Mise à jour {version} appliquée',
    'update.check': 'Rechercher une mise à jour',
    'update.none': 'Vous avez la dernière version ({version})',
    'update.found': 'Nouvelle version {version} trouvée, redémarrage…',
    'offline': 'Hors ligne — version en cache',

    'profiles.who': 'Qui regarde ?',

    'profiles.preparing': 'On prépare tes programmes',
    'profiles.add': 'Ajouter un profil',
    'profiles.edit': 'Modifier le profil',
    'profiles.manage': 'Gérer les profils',
    'profile.name': 'Nom',
    'profile.avatar': 'Avatar',
    'profile.type': 'Type',
    'profile.adult': 'Adulte',
    'profile.kid': 'Enfant',
    'profile.pin': 'Code PIN (optionnel)',
    'profile.delete': 'Supprimer le profil',
    'profile.deleteConfirm': 'Supprimer le profil {name} et tout son historique ?',
    'profile.save': 'Enregistrer',

    'pin.enter': 'Saisissez le code PIN',
    'pin.parent': 'Code PIN parent',
    'pin.wrong': 'Code PIN incorrect',
    'pin.create': 'Créez le code PIN parent (4 chiffres)',
    'pin.confirm': 'Confirmez le code PIN',

    'setup.welcome': 'Bienvenue',
    'setup.intro': 'Configurons votre application.',
    'setup.addSource': 'Ajouter une playlist',
    'source.name': 'Nom de la playlist',
    'source.type': 'Type',
    'source.m3u': 'M3U / M3U8 (URL)',
    'source.xtream': 'Xtream Codes',
    'source.url': 'URL de la playlist',
    'source.server': 'Serveur',
    'source.user': 'Utilisateur',
    'source.pass': 'Mot de passe',
    'source.epg': 'URL EPG (XMLTV, optionnel)',
    'source.save': 'Enregistrer',
    'source.loading': 'Chargement de la playlist…',
    'source.error': 'Impossible de charger la playlist : {msg}',

    'menu.home': 'Accueil',
    'menu.live': 'TV en direct',
    'menu.movies': 'Films',
    'menu.series': 'Séries',
    'menu.guide': 'Guide TV',
    'menu.search': 'Recherche',
    'menu.favs': 'Favoris',
    'menu.playlist': 'Playlists',
    'menu.settings': 'Paramètres',
    'menu.profiles': 'Changer de profil',

    'home.continue': 'Reprendre la lecture',
    'home.nextEp': 'épisode suivant',
    'home.newSeasons': 'Nouvelles saisons pour vous',
    'home.reco': 'Recommandé pour vous',
    'home.because': 'Parce que vous avez regardé {title}',
    'home.recent': 'Ajoutés récemment',
    'perf.title': 'Diagnostic de fluidité',
    'perf.note': 'Affiche en bas à droite le temps de réaction de chaque flèche (en millisecondes). Se coupe au redémarrage de l\'app.',
    'perf.on': 'Diagnostic : activé',
    'perf.off': 'Diagnostic : désactivé',
    'home.topSeries': 'Top 10 des séries du moment',
    'home.topMovies': 'Top 10 des films du moment',
    'home.favs': 'Mes favoris',
    'home.empty': 'Aucun contenu pour le moment',

    'badge.newSeason': 'NOUVELLE SAISON',
    'badge.newEpisode': 'NOUVEL ÉPISODE',

    'newSeason.title': 'Nouvelle saison disponible',
    'newEpisode.title': 'Nouvel épisode disponible',
    'newContent.title': 'Nouveautés dans vos séries',
    'newSeason.one': '{title} — Saison {season}',
    'newEpisode.one': '{title} — Nouvel épisode',

    'btn.watch': 'Regarder',
    'btn.later': 'Plus tard',
    'btn.ok': 'OK',
    'btn.cancel': 'Annuler',
    'btn.yes': 'Oui',
    'btn.no': 'Non',
    'btn.back': 'Retour',
    'btn.play': 'Lecture',
    'btn.resume': 'Reprendre à {time}',
    'btn.restart': 'Depuis le début',
    'btn.fav': 'Ajouter aux favoris',
    'btn.unfav': 'Retirer des favoris',
    'btn.markSeen': 'Marquer comme vu',
    'btn.markUnseen': 'Marquer comme non vu',
    'btn.seasonSeen': 'Saison {n} vue',
    'btn.seasonUnseen': 'Saison {n} non vue',
    'btn.episodes': 'Épisodes',
    'season.n': 'Saison {n}',
    'episode.n': 'Épisode {n}',

    'player.next': 'Épisode suivant dans {s} s',
    'player.nextCancel': 'Annuler',
    'player.prevChannel': 'Chaîne précédente',
    'player.noTracks': 'Aucune piste disponible',
    'player.noChannel': 'Aucune chaîne n° {n}',
    'player.quality': 'Qualité',
    'player.options': 'Options',
    'quit.title': 'Quitter Mon IPTV ?',
    'quit.body': 'L’application va se fermer.',
    'quit.yes': 'Quitter',
    'player.nextEp': 'Épisode suivant',
    'player.prevEp': 'Épisode précédent',
    'player.episodes': 'Choisir un épisode',
    'player.seriesPage': 'Fiche de la série',
    'player.longOk': '◀ ▶ : volume · ▲ ▼ : chaîne · OK long : options',
    'player.back10': 'Reculer de 10 s',
    'player.fwd10': 'Avancer de 10 s',
    'player.play': 'Lecture',
    'player.pause': 'Pause',
    'player.on': 'oui',
    'player.off': 'non',
    'player.speed': 'Vitesse',
    'player.sleep': 'Mise en veille',
    'player.sleepLeft': 'Veille dans {m} min',
    'player.sleepOff': 'Désactivée',
    'player.sleepWarn': 'Mise en veille dans {s} s · OK : annuler',
    'player.sleepCancel': 'Mise en veille annulée',
    'player.speedNo': 'Vitesse non prise en charge par cette TV pour cette vidéo',
    'player.noSubs': 'Pas de sous-titres pour cette vidéo',
    'player.vodHint': 'OK : commandes · ◀ ▶ : avancer / reculer · ▲ ▼ : volume · OK long : options',
    'player.barHint': '◀ ▶ : se déplacer (insister = plus loin) · OK : lecture / pause · ▼ : boutons',
    'player.volRemote': 'Volume : utilisez les touches volume de la télécommande',
    'player.ctrlHint': '◀ ▶ : choisir · OK : valider · ▲ : barre de progression',
    'player.qualityHint': 'OK : changer',
    'player.qualityPick': '◀ ▶ choisir · OK valider',
    'player.qualityFallback': 'Version {from} indisponible : passage en {to}',
    'player.audio': 'Piste audio',
    'player.subs': 'Sous-titres',
    'player.subsOff': 'Désactivés',
    'player.aspect': 'Format d\'image',
    'player.aspect.auto': 'Auto',
    'player.aspect.full': 'Plein écran',
    'player.aspect.fit': 'Ajusté',
    'player.aspect.zoom': 'Zoom',
    'player.now': 'Maintenant',
    'player.nextProg': 'Ensuite',
    'player.error': 'Lecture impossible : {msg}',
    'player.providerEmpty': 'Vidéo indisponible chez votre fournisseur : il renvoie un fichier vide. Réessayez plus tard ou choisissez une autre version.',
    'player.noEpg': 'Pas d\'information de programme',

    'guide.title': 'Guide TV',

    'search.title': 'Recherche',
    'search.placeholder': 'Tapez votre recherche',
    'search.channels': 'Chaînes',
    'search.movies': 'Films',
    'search.series': 'Séries',
    'search.programs': 'Programmes',
    'search.none': 'Aucun résultat',

    'settings.title': 'Paramètres',
    'settings.version': 'Version {version}',
    'settings.sources': 'Playlists',
    'settings.categories': 'Catégories',
    'settings.hide': 'Masquer',
    'settings.show': 'Afficher',
    'settings.moveUp': 'Monter',
    'settings.moveDown': 'Descendre',
    'settings.kidCats': 'Catégories autorisées (profil Enfant)',
    'settings.parentPin': 'Changer le code PIN parent',
    'settings.refresh': 'Rafraîchir la playlist et l\'EPG',
    'settings.refreshing': 'Rafraîchissement…',
    'settings.backup': 'Sauvegarde',
    'settings.liveChannels': 'Chaînes en direct',
    'settings.groupOn': 'Regrouper les qualités : activé',
    'settings.groupOff': 'Regrouper les qualités : désactivé',
    'settings.groupNote': 'Une chaîne proposée en SD, HD, FHD, 4K… n\'apparaît qu\'une fois. Touche JAUNE pendant la lecture pour changer de qualité.',
    'settings.defaultQuality': 'Qualité par défaut',
    'settings.qBest': 'Meilleure disponible',
    'settings.forgetQualities': 'Oublier les qualités choisies par chaîne',
    'settings.qualitiesForgotten': 'Qualités par chaîne oubliées',
    'settings.export': 'Exporter les profils',
    'settings.import': 'Importer une sauvegarde',
    'settings.exportCode': 'Code de sauvegarde',
    'settings.importDone': 'Sauvegarde importée',
    'settings.importError': 'Sauvegarde invalide',
    'transfer.send': '📡 Envoyer vers une autre TV',
    'transfer.receive': '📥 Recevoir d\'une autre TV',
    'transfer.ipTitle': 'Adresse de l\'autre TV (affichée dans « Recevoir d\'une autre TV »)',
    'transfer.badIp': 'Adresse invalide (exemple : 192.168.86.59)',
    'transfer.sending': 'Envoi des profils…',
    'transfer.sent': 'Profils envoyés : confirmez sur l\'autre TV',
    'transfer.unreachable': 'TV {ip} injoignable : « Recevoir d\'une autre TV » doit être ouvert sur elle, sur le même Wi-Fi',
    'transfer.waiting': 'Adresse de cette TV : {ip}\n\nSur l\'autre TV : Paramètres → Sauvegarde → « Envoyer vers une autre TV », puis saisissez cette adresse.\n\nLes profils, l\'historique, les favoris, les réglages et les identifiants IPTV seront copiés ici.',
    'transfer.confirmTitle': 'Profils reçus',
    'transfer.confirm': 'Profils reçus de la TV {from}. Remplacer toutes les données de cette TV ? (Une copie de l\'état actuel est gardée.)',
    'transfer.replace': 'Remplacer',
    'recoLang.title': 'Langue des recommandations',
    'recoLang.note': 'Titres marqués dans une autre langue (EN, US, VOSTFR…, dans le nom ou la catégorie) écartés des suggestions de l’accueil. Ils restent dans Films et Séries.',
    'recoLang.fr': 'Français uniquement : activé',
    'recoLang.all': 'Français uniquement : désactivé (toutes langues)',
    'lic.section': 'Licence',
    'lic.price': '6 €',
    'lic.titleEnd': 'Votre essai gratuit est terminé',
    'lic.titleTrial': 'Essai gratuit : {n} jour(s) restant(s)',
    'lic.intro': 'Débloquez Mon IPTV à vie sur cette TV pour {price}, en une seule fois.',
    'lic.how': 'Scannez le QR code avec votre téléphone et payez : la TV se débloque toute seule.',
    'lic.legal': 'En payant, vous demandez l’accès immédiat et renoncez au droit de rétractation (art. VI.53 CDE). Conditions : moniptv.github.io/legal.html',
    'lic.code': 'Code de cette TV : {code}',
    'lic.check': 'J\'ai payé : vérifier',
    'lic.restore': 'Déjà acheté ? Récupérer avec mon e-mail',
    'lic.email': 'E-mail utilisé lors du paiement',
    'lic.later': 'Continuer l\'essai ({n} j)',
    'lic.checking': 'Vérification…',
    'lic.notYet': 'Paiement pas encore reçu. Il arrive en général en quelques secondes.',
    'lic.offline': 'Serveur de licence injoignable : vérifiez la connexion Internet.',
    'lic.unknownEmail': 'Aucun achat trouvé : vérifiez l\'e-mail et le code de récupération.',
    'lic.recoveryKey': 'Code de récupération (remis à l\'achat, ex. ABCD-EFGH-JKLM)',
    'lic.rkNote': 'Notez ce code de récupération : {key}. Il permet de réinstaller la licence (avec l\'e-mail du paiement).',
    'lic.rkShow': 'Code de récupération : {key}',

    'lic.thanks': 'Merci ! Mon IPTV est débloquée à vie sur cette TV.',
    'lic.trialToast': 'Essai gratuit : {n} jour(s) restant(s). Licence à vie : Paramètres.',
    'lic.trialLeft': 'Essai gratuit : {n} jour(s) restant(s).',
    'lic.active': 'Licence à vie activée sur cette TV. Merci !',
    'lic.buy': 'Acheter la licence à vie',
    'sync.title': 'Synchronisation des TV',
    'sync.note': 'Reprise, « vu », favoris, profils et catégories affichées partagés entre les TV du même Wi-Fi. Le Chromecast sert de relais : il suffit qu\'il soit allumé (Mon IPTV y a été installée et ouverte une fois). Faites d\'abord un transfert (Sauvegarde) pour avoir les mêmes profils.',
    'sync.hubIs': 'Cette TV est le relais. Adresse à saisir sur l\'autre TV : {ip}',
    'player.copyFallback': 'Cette version ne se lit pas : lecture d’une autre version',
    'sync.find':'Rechercher le Chromecast sur le Wi-Fi',
    'sync.finding': 'Recherche du Chromecast… (jusqu’à 30 s)',
    'sync.found': 'Chromecast trouvé : {ip}',
    'sync.notFound': 'Chromecast introuvable : est-il allumé, sur le même Wi-Fi ?',
    'sync.setHub':'Saisir l\'adresse du Chromecast',
    'sync.hubIp': 'Relais : {ip} (modifier)',
    'sync.hubTitle': 'Adresse du Chromecast (affichée dans ses Paramètres → Synchronisation)',
    'sync.on': 'Synchronisation : activée',
    'sync.off': 'Synchronisation : désactivée',
    'sync.now': 'Synchroniser maintenant',
    'sync.running': 'Synchronisation…',
    'sync.done': 'Synchronisé',
    'sync.failed': 'Synchronisation impossible ({err}) : le Chromecast est-il allumé ?',
    'sync.last': 'Dernière synchronisation : {time}',

    'kids.exitPin': 'Code PIN parent requis pour quitter le profil Enfant',

    'colors.hint': 'Rouge : favori · Vert : vu/non vu · Jaune : catégories · Bleu : recherche',

    'kb.shift': 'Maj',
    'kb.space': 'Espace',
    'kb.delete': 'Effacer',
    'kb.ok': 'Valider',
    'kb.show': 'Afficher',
    'kb.hide': 'Masquer',
    'kb.phone': '📱 Clavier du téléphone',
    'kb.phoneHelp': 'Plus rapide : « Clavier du téléphone », puis tapez ou collez depuis l\'appli Google TV ou SmartThings du téléphone.',

    'btn.save': 'Enregistrer',
    'btn.delete': 'Supprimer',
    'btn.edit': 'Modifier',
    'btn.add': 'Ajouter',
    'xmas.section': 'Noël et animations',
    'xmas.modeTitle': 'Mode Noël',
    'xmas.mode.auto': 'Auto',
    'xmas.mode.on': 'Toujours',
    'xmas.mode.off': 'Désactivé',
    'xmas.modeNote': 'Auto : actif du 1er au 31 décembre, puis se désactive tout seul.',
    'xmas.animTitle': 'Animations',
    'xmas.anim.full': 'Complètes',
    'xmas.anim.reduced': 'Réduites',
    'xmas.anim.off': 'Désactivées',
    'xmas.hello': 'Joyeux Noël, {name}',
    'xmas.count': 'Plus que {n} jours avant Noël',
    'xmas.countOne': 'Plus qu\'un jour avant Noël',
    'xmas.merry': 'Joyeux Noël !',
    'xmas.holidays': 'Bonnes fêtes !',
    'btn.close': 'Fermer',
    'btn.fix': 'Corriger',
    'btn.ignore': 'Ignorer',
    'btn.details': 'Fiche',
    'btn.watchChannel': 'Regarder la chaîne',
    'toast.favAdded': 'Ajouté à Mes favoris',
    'toast.favRemoved': 'Retiré de Mes favoris',
    'toast.markedSeen': 'Marqué comme vu',
    'likes.title': 'Mes goûts',
    'likes.hint': 'Choisissez tous les styles que vous aimez : les recommandations s\'adaptent.',
    'likes.count': '{n} style(s) choisi(s)',
    'likes.save': 'Enregistrer',
    'likes.none': 'Aucun style choisi',
    'home.refresh': 'Mettre à jour la playlist',
    'settings.tmdb': 'Résumés, affiches et bandes-annonces (TMDB)',
    'settings.tmdbHint': 'Facultatif et gratuit : connectez votre compte themoviedb.org pour afficher les résumés, les affiches manquantes et les bandes-annonces des films et séries.',
    'settings.tmdbKey': 'Clé API TMDB',
    'settings.tmdbSet': 'Clé enregistrée',
    'settings.tmdbNone': 'Aucune clé',
    'settings.tmdbSaved': 'Clé TMDB enregistrée : les affiches manquantes vont être recherchées',
    'settings.tmdbRemove': 'Supprimer la clé',
    'sync.keyIs': 'Code de couplage de cette TV : {key}',
    'sync.keyEnter': 'Saisir le code de couplage de la TV relais',
    'sync.keySet': 'Code de couplage : {key} (modifier)',
    'sync.keyTitle': 'Code de couplage affiché sur la TV relais (Paramètres → Synchronisation)',
    'sync.modeHub': 'Cette TV est : le relais (appuyer pour changer)',
    'sync.modeClient': 'Cette TV est : connectée à une autre TV (appuyer pour changer)',
    'sync.tutoTitle': 'Comment connecter deux TV ?',
    'sync.t1': 'Les deux TV doivent être allumées et sur le même Wi-Fi. Ouvrez l\'appli une fois sur chacune.',
    'sync.t2': 'Choisissez la TV qui sert de relais (la plus souvent allumée) : sur elle, laissez « Cette TV est : le relais » et notez l\'adresse et le code de couplage affichés.',
    'sync.t3': 'Sur l\'autre TV : Paramètres → Synchronisation, puis appuyez sur « Cette TV est : le relais » pour passer en « connectée à une autre TV ».',
    'sync.t4': 'Toujours sur l\'autre TV : « Rechercher le Chromecast sur le Wi-Fi » (ou saisissez l\'adresse notée à l\'étape 2), puis « Saisir le code de couplage » : le code est affiché sur la TV relais.',
    'sync.t5': 'Activez la synchronisation puis « Synchroniser maintenant ». Reprise, « vu », favoris et profils sont ensuite partagés. Le relais doit être allumé.',
    'sync.s1': 'Le Chromecast et cette TV sont sur le même Wi-Fi, le Chromecast est allumé et Mon IPTV y a été ouverte une fois.',
    'sync.s2': 'Faites d\'abord un transfert (Sauvegarde) pour avoir les mêmes profils sur les deux TV.',
    'sync.s3': 'Ici : « Rechercher le Chromecast sur le Wi-Fi », puis activez la synchronisation.',
    'bk.tutoTitle': 'Comment changer de TV ? (garder profils, favoris et historique)',
    'bk.t1': 'Les deux TV sont allumées, sur le même Wi-Fi, avec l\'appli ouverte sur chacune.',
    'bk.t2': 'Sur la nouvelle TV : Paramètres → Sauvegarde → « Recevoir d\'une autre TV ». Elle affiche son adresse : notez-la.',
    'bk.t3': 'Sur l\'ancienne TV : Paramètres → Sauvegarde → « Envoyer vers une autre TV », puis saisissez l\'adresse notée.',
    'bk.t4': 'Sur la nouvelle TV, confirmez « Remplacer ». Les profils, favoris, « vu » et réglages sont copiés.',
    'tmdb.qrNote': 'Scannez ce QR code avec l\'appareil photo de votre téléphone : il ouvre la page de TMDB où l\'on obtient la clé API.',
    'tmdb.t1': 'Scannez le QR code ci-dessus avec votre téléphone. TMDB demande de vous connecter : connectez-vous, ou créez un compte gratuit (un e-mail à confirmer), puis rouvrez le QR code.',
    'tmdb.t2': 'Sur la page API, demandez une clé (usage personnel). Besoin d\'aide pour le formulaire ? moniptv.github.io/tmdb donne les valeurs à copier.',
    'tmdb.t3': 'Copiez la « Clé d\'API » (32 caractères), puis ici : « Clé API TMDB » et recopiez-la.',
    'tmdb.t4': 'Ouvrez la fiche d\'un film ou d\'une série : le bouton « Bande-annonce » et le résumé apparaissent.',
    'tmdb.attribution': 'Ce produit utilise l\'API TMDB mais n\'est ni approuvé ni certifié par TMDB.',
    'tmdb.tutoTitle': 'Comment connecter TMDB ? (gratuit)',
    'btn.trailer': 'Bande-annonce',
    'trailer.none': 'Aucune bande-annonce disponible pour ce titre',
    'trailer.loading': 'Chargement de la bande-annonce…',
    'trailer.close': 'Retour : fermer la bande-annonce',
    'detail.noPlot': 'Résumé non disponible',
    'hint.fav': 'Favori',
    'hint.seen': 'Vu / non vu',
    'hint.cats': 'Catégories',
    'hint.filter': 'Filtre (ou ▲ en haut)',
    'hint.hide': 'Masquer / afficher',
    'hint.check': 'Cocher / décocher',
    'hint.up': 'Monter',
    'hint.down': 'Descendre',

    'profiles.done': 'Terminé',
    'profile.none': 'Aucun',
    'profile.pinSet': 'Défini',
    'profile.pinRemove': 'Retirer le code PIN',
    'profile.pinMismatch': 'Les deux codes sont différents',
    'profile.nameDefault': 'Profil {n}',
    'profile.nameEmpty': 'Entrez un nom de profil',
    'profile.new': 'Nouveau profil',
    'profile.kidInfo': 'Le profil Enfant ne montre que les catégories autorisées',

    'setup.start': 'Commencer',
    'setup.pinInfo': 'Le code PIN parent protège les paramètres, les profils et la sortie du profil Enfant.',
    'setup.demo': 'Playlist de démonstration',
    'pin.mismatch': 'Les deux codes sont différents, recommencez',
    'pin.old': 'Ancien code PIN parent',
    'pin.new': 'Nouveau code PIN parent',
    'pin.changed': 'Code PIN parent modifié',
    'source.add': 'Ajouter une playlist',
    'source.edit': 'Modifier la playlist',
    'source.nameDefault': 'Ma playlist',
    'source.missing': 'Renseignez les champs obligatoires',
    'source.on': 'Activée',
    'source.off': 'Désactivée',
    'source.use': 'Utiliser',
    'source.inUse': '✓ Utilisée',
    'source.oneAtATime': 'Une seule playlist est affichée à la fois. Les autres restent enregistrées : « Utiliser » bascule dessus (aussi depuis le menu → Playlists).',
    'source.choose': 'Choisir la playlist',
    'source.switched': 'Playlist : {name}',
    'source.deleteConfirm': 'Supprimer la playlist {name} ?',
    'source.empty': 'Aucune playlist',

    'browse.all': 'Toutes',
    'browse.favs': 'Favoris',
    'browse.allFavs': 'Tous les favoris',
    'browse.empty': 'Aucun élément dans cette catégorie',
    'browse.hide': 'Masquer cette catégorie',
    'browse.manage': 'Catégorie',

    'detail.loading': 'Chargement…',
    'detail.resumeEp': 'Reprendre {code}',
    'detail.playEp': 'Lecture {code}',
    'detail.cast': 'Acteurs',
    'detail.director': 'Réalisateur',
    'detail.noEpisodes': 'Aucun épisode',
    'detail.inProgress': 'En cours',
    'detail.seen': 'Vu',

    'guide.allCats': 'Toutes les catégories',
    'guide.noChannels': 'Aucune chaîne',
    'guide.filter': 'Filtrer par catégorie',

    'search.hint': 'Saisissez au moins 2 lettres',

    'settings.update': 'Rechercher une mise à jour',
    'beta.title': 'Version de test',
    'beta.note': 'Essayer les nouveautés avant leur publication. Vos profils et votre historique sont conservés.',
    'beta.running': 'Version de test en cours d\'utilisation.',
    'beta.on': 'Version de test : activée',
    'beta.off': 'Version de test : désactivée',
    'beta.restart': 'Redémarrage de l\'application…',
    'beta.failed': 'Version de test indisponible : version normale chargée',
    'settings.updating': 'Recherche en cours…',
    'settings.kids': 'Profil Enfant',
    'settings.auto': 'Présélection automatique',
    'settings.autoDone': 'Présélection automatique appliquée',
    'settings.saved': 'Enregistré',
    'settings.pin': 'Code PIN parent',
    'settings.refreshDone': 'Playlist et EPG mis à jour',
    'settings.exportFile': 'Exporter vers un fichier',
    'settings.importFile': 'Importer depuis un fichier',
    'settings.importCode': 'Importer en saisissant le code',
    'settings.exportHelp': 'Copiez ce code pour le restaurer plus tard.',
    'settings.live': 'TV en direct',
    'settings.movies': 'Films',
    'settings.series': 'Séries',
    'settings.hidden': 'masquée',
    'settings.multi': '☑ Sélection multiple',
    'settings.checkAll': 'Tout cocher',
    'settings.uncheckAll': 'Tout décocher',
    'settings.checkWord': 'Cocher par mot…',
    'settings.clearFilter': '✕ « {w} » : tout revoir',
    'settings.filterNone': 'Aucune catégorie ne contient « {w} ».',
    'settings.hideSel': 'Masquer la sélection',
    'settings.showSel': 'Afficher la sélection',
    'settings.multiDone': 'Terminer',
    'settings.checkedCount': '{n} cochée(s)',
    'settings.bulkHidden': '{n} catégorie(s) masquée(s)',
    'settings.bulkShown': '{n} catégorie(s) affichée(s)',
    'settings.switchProfile': 'Changer de profil',
    'settings.menuActions': 'Actions',
    'settings.exportedTo': 'Sauvegarde écrite : {path}',

    'error.network': 'Pas de connexion Internet',
    'error.generic': 'Une erreur est survenue',
    'firstRun.needNet': 'Connexion Internet requise au premier lancement'
  };

  function interpolate(text, vars) {
    if (!vars) return text;
    return text.replace(/\{(\w+)\}/g, function (match, name) {
      return Object.prototype.hasOwnProperty.call(vars, name) && vars[name] !== undefined && vars[name] !== null
        ? String(vars[name])
        : match;
    });
  }

  IPTV.i18n = {
    strings: strings,
    t: function (key, vars) {
      if (!Object.prototype.hasOwnProperty.call(strings, key)) return key;
      var out = interpolate(strings[key], vars);
      // Version publique : le nom du produit est « IPTV Box » (« Mon IPTV » reste le nom de la version de la maison)
      return window.SHELL_EDITION === 'public' && typeof out === 'string' ? out.replace(/Mon IPTV/g, 'IPTV Box') : out;
    }
  };
})(window.IPTV);


/* ---- ui/avatars.js ---- */
(function (IPTV) {
  'use strict';

  var AVATARS = [
    { id: 'fox', svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="18" fill="#FF7A1A"/><polygon points="20,24 40,40 18,52" fill="#C2410C"/><polygon points="80,24 60,40 82,52" fill="#C2410C"/><ellipse cx="50" cy="58" rx="30" ry="26" fill="#FDBA74"/><ellipse cx="50" cy="68" rx="14" ry="10" fill="#FFF7ED"/><circle cx="39" cy="54" r="4" fill="#1F2937"/><circle cx="61" cy="54" r="4" fill="#1F2937"/><ellipse cx="50" cy="66" rx="4" ry="3" fill="#1F2937"/></svg>' },
    { id: 'cat', svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="18" fill="#8B5CF6"/><polygon points="22,46 28,18 46,34" fill="#F5F3FF"/><polygon points="78,46 72,18 54,34" fill="#F5F3FF"/><circle cx="50" cy="58" r="30" fill="#F5F3FF"/><ellipse cx="40" cy="54" rx="4" ry="5" fill="#1F2937"/><ellipse cx="60" cy="54" rx="4" ry="5" fill="#1F2937"/><polygon points="46,62 54,62 50,66" fill="#F472B6"/><path d="M20 62 L38 65 M20 70 L38 68 M80 62 L62 65 M80 70 L62 68" stroke="#1F2937" stroke-width="2" stroke-linecap="round" fill="none"/><path d="M50 66 Q46 72 42 70 M50 66 Q54 72 58 70" stroke="#1F2937" stroke-width="2" stroke-linecap="round" fill="none"/></svg>' },
    { id: 'panda', svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="18" fill="#0EA5E9"/><circle cx="28" cy="30" r="11" fill="#1F2937"/><circle cx="72" cy="30" r="11" fill="#1F2937"/><circle cx="50" cy="54" r="32" fill="#FFFFFF"/><ellipse cx="38" cy="50" rx="9" ry="11" fill="#1F2937"/><ellipse cx="62" cy="50" rx="9" ry="11" fill="#1F2937"/><circle cx="38" cy="50" r="3" fill="#FFFFFF"/><circle cx="62" cy="50" r="3" fill="#FFFFFF"/><ellipse cx="50" cy="66" rx="5" ry="3.5" fill="#1F2937"/><path d="M44 74 Q50 79 56 74" stroke="#1F2937" stroke-width="2.5" stroke-linecap="round" fill="none"/></svg>' },
    { id: 'robot', svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="18" fill="#14B8A6"/><line x1="50" y1="30" x2="50" y2="20" stroke="#E2E8F0" stroke-width="4"/><circle cx="50" cy="17" r="5" fill="#FACC15"/><rect x="24" y="30" width="52" height="46" rx="10" fill="#E2E8F0"/><rect x="34" y="44" width="12" height="10" rx="3" fill="#0F172A"/><rect x="54" y="44" width="12" height="10" rx="3" fill="#0F172A"/><rect x="38" y="62" width="24" height="5" rx="2" fill="#0F172A"/></svg>' },
    { id: 'astronaut', svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="18" fill="#6366F1"/><circle cx="50" cy="50" r="31" fill="#FFFFFF"/><ellipse cx="50" cy="54" rx="22" ry="18" fill="#1E293B"/><circle cx="42" cy="47" r="4" fill="#60A5FA"/><path d="M42 61 Q50 67 58 61" stroke="#93C5FD" stroke-width="2.5" stroke-linecap="round" fill="none"/></svg>' },
    { id: 'owl', svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="18" fill="#F59E0B"/><polygon points="26,34 30,18 42,30" fill="#78350F"/><polygon points="74,34 70,18 58,30" fill="#78350F"/><ellipse cx="50" cy="56" rx="28" ry="30" fill="#92400E"/><ellipse cx="50" cy="80" rx="14" ry="8" fill="#FDE68A"/><circle cx="38" cy="50" r="11" fill="#FEF3C7"/><circle cx="62" cy="50" r="11" fill="#FEF3C7"/><circle cx="38" cy="50" r="5" fill="#1F2937"/><circle cx="62" cy="50" r="5" fill="#1F2937"/><polygon points="46,58 54,58 50,66" fill="#F97316"/></svg>' },
    { id: 'lion', svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="18" fill="#EF4444"/><circle cx="50" cy="52" r="36" fill="#FACC15"/><circle cx="50" cy="54" r="24" fill="#FDE68A"/><circle cx="42" cy="50" r="3.5" fill="#1F2937"/><circle cx="58" cy="50" r="3.5" fill="#1F2937"/><polygon points="46,60 54,60 50,65" fill="#92400E"/><path d="M50 65 Q45 72 41 69 M50 65 Q55 72 59 69" stroke="#92400E" stroke-width="2" stroke-linecap="round" fill="none"/></svg>' },
    { id: 'rabbit', svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="18" fill="#FB7185"/><ellipse cx="38" cy="24" rx="8" ry="22" fill="#FFFFFF"/><ellipse cx="62" cy="24" rx="8" ry="22" fill="#FFFFFF"/><ellipse cx="38" cy="26" rx="3.5" ry="13" fill="#FECDD3"/><ellipse cx="62" cy="26" rx="3.5" ry="13" fill="#FECDD3"/><circle cx="50" cy="62" r="26" fill="#FFFFFF"/><circle cx="41" cy="60" r="3.5" fill="#1F2937"/><circle cx="59" cy="60" r="3.5" fill="#1F2937"/><circle cx="34" cy="70" r="4" fill="#FECDD3"/><circle cx="66" cy="70" r="4" fill="#FECDD3"/><ellipse cx="50" cy="68" rx="3.5" ry="2.5" fill="#E11D48"/><path d="M45 73 Q50 77 55 73" stroke="#1F2937" stroke-width="2" stroke-linecap="round" fill="none"/></svg>' },
    { id: 'dino', svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="18" fill="#10B981"/><polygon points="34,38 42,22 50,38" fill="#065F46"/><polygon points="50,38 58,22 66,38" fill="#065F46"/><ellipse cx="50" cy="56" rx="30" ry="24" fill="#ECFDF5"/><circle cx="40" cy="52" r="4.5" fill="#064E3B"/><circle cx="60" cy="52" r="4.5" fill="#064E3B"/><circle cx="41.5" cy="50.5" r="1.5" fill="#FFFFFF"/><circle cx="61.5" cy="50.5" r="1.5" fill="#FFFFFF"/><path d="M40 66 Q50 72 60 66" stroke="#064E3B" stroke-width="3" stroke-linecap="round" fill="none"/></svg>' },
    { id: 'unicorn', svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="18" fill="#D946EF"/><ellipse cx="50" cy="44" rx="30" ry="24" fill="#F0ABFC"/><polygon points="50,10 44,38 56,38" fill="#FACC15"/><ellipse cx="50" cy="62" rx="24" ry="22" fill="#FFFFFF"/><circle cx="40" cy="60" r="4" fill="#1F2937"/><circle cx="60" cy="60" r="4" fill="#1F2937"/><circle cx="34" cy="70" r="3.5" fill="#FBCFE8"/><circle cx="66" cy="70" r="3.5" fill="#FBCFE8"/><path d="M44 70 Q50 75 56 70" stroke="#1F2937" stroke-width="2.5" stroke-linecap="round" fill="none"/></svg>' },
    { id: 'alien', svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="18" fill="#A3E635"/><line x1="40" y1="22" x2="34" y2="10" stroke="#1F2937" stroke-width="2.5"/><line x1="60" y1="22" x2="66" y2="10" stroke="#1F2937" stroke-width="2.5"/><circle cx="34" cy="8" r="4" fill="#FACC15"/><circle cx="66" cy="8" r="4" fill="#FACC15"/><ellipse cx="50" cy="52" rx="30" ry="34" fill="#C084FC"/><ellipse cx="38" cy="50" rx="9" ry="11" fill="#FFFFFF"/><ellipse cx="62" cy="50" rx="9" ry="11" fill="#FFFFFF"/><circle cx="40" cy="52" r="4" fill="#1F2937"/><circle cx="64" cy="52" r="4" fill="#1F2937"/><path d="M42 72 Q50 78 58 72" stroke="#1F2937" stroke-width="2.5" stroke-linecap="round" fill="none"/></svg>' },
    { id: 'penguin', svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="18" fill="#1E3A8A"/><ellipse cx="50" cy="56" rx="28" ry="34" fill="#0F172A"/><ellipse cx="50" cy="62" rx="18" ry="24" fill="#FFFFFF"/><circle cx="42" cy="40" r="5" fill="#FFFFFF"/><circle cx="58" cy="40" r="5" fill="#FFFFFF"/><circle cx="42" cy="40" r="2.5" fill="#0F172A"/><circle cx="58" cy="40" r="2.5" fill="#0F172A"/><polygon points="44,50 56,50 50,60" fill="#FB923C"/><ellipse cx="40" cy="88" rx="7" ry="4" fill="#FB923C"/><ellipse cx="60" cy="88" rx="7" ry="4" fill="#FB923C"/></svg>' },
    { id: 'bear', svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="18" fill="#B45309"/><circle cx="28" cy="28" r="11" fill="#78350F"/><circle cx="72" cy="28" r="11" fill="#78350F"/><circle cx="50" cy="54" r="32" fill="#F5CBA7"/><ellipse cx="50" cy="66" rx="14" ry="11" fill="#FDEBD0"/><circle cx="40" cy="50" r="4" fill="#1F2937"/><circle cx="60" cy="50" r="4" fill="#1F2937"/><ellipse cx="50" cy="60" rx="5" ry="4" fill="#1F2937"/><path d="M50 64 L50 68 M44 70 Q50 74 56 70" stroke="#1F2937" stroke-width="2.5" stroke-linecap="round" fill="none"/></svg>' },
    { id: 'frog', svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="18" fill="#15803D"/><circle cx="32" cy="36" r="12" fill="#FFFFFF"/><circle cx="68" cy="36" r="12" fill="#FFFFFF"/><circle cx="34" cy="38" r="5" fill="#1F2937"/><circle cx="66" cy="38" r="5" fill="#1F2937"/><ellipse cx="50" cy="62" rx="36" ry="24" fill="#A3E635"/><path d="M30 64 Q50 80 70 64" stroke="#14532D" stroke-width="3" stroke-linecap="round" fill="none"/></svg>' },
    { id: 'ghost', svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="18" fill="#06B6D4"/><path d="M24 50 Q24 22 50 22 Q76 22 76 50 L76 82 L68 74 L60 82 L50 74 L40 82 L32 74 L24 82 Z" fill="#FFFFFF"/><ellipse cx="40" cy="48" rx="4" ry="6" fill="#1F2937"/><ellipse cx="60" cy="48" rx="4" ry="6" fill="#1F2937"/><ellipse cx="50" cy="62" rx="5" ry="6" fill="#1F2937"/><circle cx="32" cy="60" r="4" fill="#FBCFE8"/><circle cx="68" cy="60" r="4" fill="#FBCFE8"/></svg>' },
    { id: 'star', svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="18" fill="#FACC15"/><polygon points="50,16 58.8,37.9 82.3,39.5 64.3,54.6 70,77.5 50,65 30,77.5 35.7,54.6 17.7,39.5 41.2,37.9" fill="#FFFFFF"/><circle cx="44" cy="46" r="2.5" fill="#1F2937"/><circle cx="56" cy="46" r="2.5" fill="#1F2937"/><path d="M44 54 Q50 59 56 54" stroke="#1F2937" stroke-width="2.5" stroke-linecap="round" fill="none"/></svg>' }
  ];

  // Avatars illustrés (images publiées dans docs/avatars/<id>.jpg), affichés en premier.
  // Ids stables : ils sont stockés dans les profils.
  var PHOTOS = ['p-noel-lutin', 'p-noel-santa', 'p-noel-renne', 'p-noel-bonhomme',
    'p-horreur-citrouille', 'p-horreur-fantome', 'p-horreur-squelette', 'p-horreur-zombie', 'p-horreur-vampire',
    'p-chat-noir', 'p-sorcier', 'p-sorciere', 'p-superheros', 'p-astronaute', 'p-dragon', 'p-princesse',
    'p-chevalier', 'p-gamer', 'p-foot', 'p-licorne'];

  function base() {
    var b = IPTV.app && IPTV.app.remoteBase ? IPTV.app.remoteBase() : '';
    return b || '../docs/'; // banc dev : servi depuis /dev/
  }

  var all = null, allBase = null;
  function list() {
    var b = base();
    if (all && allBase === b) return all;
    allBase = b;
    // Avatars personnels empaquetés dans la coquille (chemins relatifs à l'index.html local de la TV)
    var local = (window.LOCAL_AVATARS || []).map(function (a) {
      return { id: a.id, svg: '<img class="avatar-img" src="' + a.src + '" alt="">' };
    });
    all = local.concat(PHOTOS.map(function (id) {
      return { id: id, svg: '<img class="avatar-img" src="' + b + 'avatars/' + id + '.jpg" alt="">' };
    })).concat(AVATARS);
    return all;
  }

  function get(id) {
    var l = list();
    for (var i = 0; i < l.length; i++) {
      if (l[i].id === id) {
        return l[i].svg;
      }
    }
    return AVATARS[0].svg;
  }

  IPTV.avatars = {
    list: list,
    get: get
  };
})(window.IPTV);


/* ---- core/kids-keywords.js ---- */
(function (IPTV) {
  'use strict';

  // Mots-clés en minuscules, sans accents (comparaison après normalisation).
  IPTV.kidsKeywords = {
    include: [
      'enfant', 'enfants', 'kids', 'kid', 'kidz', 'jeunesse', 'animation',
      'dessin anime', 'dessins animes', 'dessins', 'junior', 'famille', 'family',
      'cartoon', 'cartoons', 'cartoon network', 'cartoonito', 'disney', 'disney junior',
      'pixar', 'dreamworks', 'nickelodeon', 'nick jr', 'gulli', 'tiji', 'canal j',
      'boomerang', 'piwi', 'baby', 'bebe', 'babytv', 'children', 'childrens', 'toons',
      'toonami', 'manga kids', 'minikids', 'mini kids', 'ludo', 'okoo', 'teletoon',
      'tfou', 'tfou max', 'boing', 'ketnet', 'cbeebies', 'cbbc', 'pbs kids',
      'discovery kids', 'kabillion', 'jimjam', 'kinder', 'enfance', 'bambini',
      'infantil', 'ninos', 'petits', 'anime', 'mangas'
    ],
    exclude: [
      'adult', 'adulte', 'xxx', '18+', '+18', 'porn', 'horreur', 'horror',
      'erotic', 'erotique', 'hot', 'sexy'
    ]
  };
})(window.IPTV);


/* ---- core/genres.js ---- */
(function (IPTV) {
  'use strict';
  var util = IPTV.util;

  /*
   * Styles de films/séries proposés au profil (« Mes goûts »).
   * id : identifiant stable stocké dans profile.likes (NE JAMAIS renommer un id existant).
   * label : libellé affiché. kw : mots-clés (minuscules, sans accents) reconnus dans
   * les genres d'un contenu (Xtream « genre », groupe M3U) ou le nom de sa catégorie,
   * en français et en anglais.
   */
  var LIST = [
    { id: 'action', label: 'Action', kw: ['action'] },
    { id: 'animation', label: 'Animation', kw: ['animation', 'anime', 'dessin anime', 'cartoon'] },
    { id: 'anime', label: 'Anime / manga', kw: ['anime', 'manga'] },
    { id: 'artsmartiaux', label: 'Arts martiaux', kw: ['arts martiaux', 'martial arts', 'kung fu', 'karate'] },
    { id: 'aventure', label: 'Aventure', kw: ['aventure', 'adventure'] },
    { id: 'biopic', label: 'Biopic', kw: ['biopic', 'biographie', 'biography'] },
    { id: 'bollywood', label: 'Bollywood', kw: ['bollywood', 'hindi'] },
    { id: 'catastrophe', label: 'Catastrophe', kw: ['catastrophe', 'disaster'] },
    { id: 'classiques', label: 'Classiques', kw: ['classique', 'classic', 'classics'] },
    { id: 'comedie', label: 'Comédie', kw: ['comedie', 'comedy', 'humour'] },
    { id: 'comediedramatique', label: 'Comédie dramatique', kw: ['comedie dramatique', 'dramedy'] },
    { id: 'comedieromantique', label: 'Comédie romantique', kw: ['comedie romantique', 'rom-com', 'romcom'] },
    { id: 'cuisine', label: 'Cuisine', kw: ['cuisine', 'cooking'] },
    { id: 'dessinanime', label: 'Dessin animé', kw: ['dessin anime', 'dessins animes', 'cartoon'] },
    { id: 'documentaire', label: 'Documentaire', kw: ['documentaire', 'documentary', 'docu'] },
    { id: 'drame', label: 'Drame', kw: ['drame', 'drama'] },
    { id: 'espionnage', label: 'Espionnage', kw: ['espionnage', 'espion', 'spy', 'spies'] },
    { id: 'famille', label: 'Famille', kw: ['famille', 'family'] },
    { id: 'fantastique', label: 'Fantastique', kw: ['fantastique', 'fantastic'] },
    { id: 'fantasy', label: 'Fantasy / merveilleux', kw: ['fantasy', 'merveilleux', 'heroic fantasy'] },
    { id: 'guerre', label: 'Guerre', kw: ['guerre', 'war', 'guerres'] },
    { id: 'histoire', label: 'Histoire', kw: ['histoire', 'historique', 'history', 'historical'] },
    { id: 'horreur', label: 'Horreur', kw: ['horreur', 'horror', 'epouvante'] },
    { id: 'jeutv', label: 'Jeu TV', kw: ['jeu tv', 'jeux tv', 'jeu televise', 'game show'] },
    { id: 'jeunesse', label: 'Jeunesse', kw: ['jeunesse', 'enfants', 'kids', 'children'] },
    { id: 'kdrama', label: 'K-drama', kw: ['k-drama', 'kdrama', 'coreen'] },
    { id: 'miniserie', label: 'Mini-série', kw: ['mini-serie', 'miniserie', 'limited series'] },
    { id: 'musical', label: 'Musical / musique', kw: ['musical', 'musicals', 'musique', 'music'] },
    { id: 'mystere', label: 'Mystère', kw: ['mystere', 'mystery', 'enigme'] },
    { id: 'nature', label: 'Nature / animaux', kw: ['nature', 'animaux', 'animal', 'wildlife'] },
    { id: 'noel', label: 'Noël', kw: ['noel', 'christmas'] },
    { id: 'policier', label: 'Policier', kw: ['policier', 'crime', 'polar', 'enquete', 'detective'] },
    { id: 'psychologique', label: 'Psychologique', kw: ['psychologique', 'psychological', 'psycho'] },
    { id: 'romance', label: 'Romance', kw: ['romance', 'romantique', 'romantic'] },
    { id: 'scifi', label: 'Science-fiction', kw: ['science fiction', 'science-fiction', 'sci-fi', 'scifi', 'sf'] },
    { id: 'sciences', label: 'Sciences', kw: ['sciences', 'decouverte', 'documentaire scientifique'] },
    { id: 'sitcom', label: 'Sitcom', kw: ['sitcom'] },
    { id: 'soap', label: 'Soap / feuilleton', kw: ['soap', 'soap opera', 'feuilleton', 'telenovela'] },
    { id: 'sport', label: 'Sport', kw: ['sport', 'sports'] },
    { id: 'superheros', label: 'Super-héros', kw: ['super-heros', 'superheros', 'super heros', 'superhero', 'superheroes'] },
    { id: 'suspense', label: 'Suspense', kw: ['suspense', 'suspence'] },
    { id: 'survie', label: 'Survie', kw: ['survie', 'survival'] },
    { id: 'talkshow', label: 'Talk-show', kw: ['talk-show', 'talk show', 'talkshow'] },
    { id: 'telerealite', label: 'Téléréalité', kw: ['telerealite', 'tele-realite', 'reality show', 'reality'] },
    { id: 'teen', label: 'Teen / ados', kw: ['teen', 'teens', 'adolescents', 'ados'] },
    { id: 'thriller', label: 'Thriller', kw: ['thriller'] },
    { id: 'truecrime', label: 'True crime', kw: ['true crime', 'faits divers'] },
    { id: 'voyage', label: 'Voyage', kw: ['voyage', 'travel'] },
    { id: 'western', label: 'Western', kw: ['western', 'westerns'] }
  ];

  // Correspondance par mot entier (évite « sf » dans « transfert »)
  var compiled = null;
  function rx() {
    if (compiled) return compiled;
    compiled = LIST.map(function (g) {
      var parts = g.kw.map(function (k) { return util.norm(k).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); });
      return { id: g.id, re: new RegExp('(^|[^a-z0-9])(' + parts.join('|') + ')($|[^a-z0-9])') };
    });
    return compiled;
  }

  var cache = typeof WeakMap === 'function' ? new WeakMap() : null;
  var catNames = null, catStamp = 0;
  function categoryName(id) {
    if (!id || !IPTV.catalog || !IPTV.catalog.allCategories) return '';
    if (!catNames || Date.now() - catStamp > 60000) {
      catNames = {};
      IPTV.catalog.allCategories().forEach(function (c) { catNames[c.id] = c.name; });
      catStamp = Date.now();
    }
    return catNames[id] || '';
  }

  var genres = {};
  genres.categoryName = categoryName;

  /*
   * Langue d'un film / d'une série d'après les marqueurs du nom et de la catégorie
   * (« EN - Titre », « |FR| Films », « Films VOSTFR », « Netflix US »…) : 'fr', 'other' ou '' (inconnue).
   * Français : FR, VF, TRUEFRENCH, MULTI (piste FR) et pays francophones. VOSTFR = version originale → 'other'.
   */
  var FR_TOK = /^(FR|FRA|FRANCE|FRENCH|FRANCAIS|VF|VFF|VFQ|VFI|TRUEFRENCH|MULTI|BE|BEL|CH|CA|QC|QUEBEC)$/;
  var OTHER_TOK = /^(EN|ENG|ENGLISH|UK|US|USA|VO|VOST|VOSTFR|SUBFRENCH|DE|GER|GERMAN|ES|ESP|SPANISH|LATINO|IT|ITA|NL|PT|BR|AR|ARAB|TR|TURK|PL|RU|IN|HINDI|KR|KOREAN|JP|JAP|CN|NORDIC|SE|DK|NO|FI|GR|RO|AL|EX[- ]?YU)$/;
  var langCache = typeof WeakMap === 'function' ? new WeakMap() : null;
  function deaccent(s) {
    try { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, ''); } catch (e) { return String(s || ''); }
  }
  // Marqueurs retenus : mots longs (VOSTFR, ENGLISH…) quelle que soit la casse ; codes courts (EN, DE, IT…)
  // seulement en MAJUSCULES, pour ne pas confondre « Robots en Fusion », « Films de Noël », « Us »
  function markers(s) {
    return deaccent(s).split(/[^A-Za-z0-9]+/).filter(function (t) {
      return t && (t.length >= 4 || t === t.toUpperCase());
    }).map(function (t) { return t.toUpperCase(); });
  }
  // Nom du titre : code en préfixe délimité (« EN - », « |EN| », « [EN] », « EN: »), code entre crochets, ou mot long
  function nameMarkers(name) {
    var s = deaccent(name), out = [], m = s.match(/^\s*[|[(]?\s*([A-Za-z]{2,10})\s*[|\]):\-–]/);
    if (m) out.push(m[1].toUpperCase());
    s.replace(/[[(|]\s*([A-Za-z]{2,10})\s*[\])|]/g, function (x, t) { out.push(t.toUpperCase()); return x; });
    s.split(/[^A-Za-z0-9]+/).forEach(function (t) { if (t.length >= 4) out.push(t.toUpperCase()); });
    return out;
  }
  genres.lang = function (item) {
    if (!item) return '';
    if (langCache && langCache.has(item)) return langCache.get(item);
    var all = nameMarkers(item.name).concat(markers(categoryName(item.categoryId))), out = '';
    if (all.some(function (t) { return FR_TOK.test(t); })) out = 'fr';
    else if (all.some(function (t) { return OTHER_TOK.test(t); })) out = 'other';
    if (langCache) langCache.set(item, out);
    return out;
  };

  genres.list = function () { return LIST.slice(); };
  genres.get = function (id) { return LIST.filter(function (g) { return g.id === id; })[0] || null; };

  // Ids des styles reconnus pour un contenu (genres + nom de catégorie)
  genres.match = function (item) {
    if (!item) return [];
    if (cache && cache.has(item)) return cache.get(item);
    var text = ' ' + util.norm((item.genres || []).join(' / ') + ' / ' + categoryName(item.categoryId)) + ' ';
    var out = [];
    rx().forEach(function (g) { if (g.re.test(text)) out.push(g.id); });
    if (cache) cache.set(item, out);
    return out;
  };

  genres._reset = function () { compiled = null; catNames = null; cache = typeof WeakMap === 'function' ? new WeakMap() : null; };
  IPTV.genres = genres;
})(window.IPTV);


/* ---- data/parsers.js ---- */
(function (IPTV) {
  'use strict';
  var util = IPTV.util;
  var parsers = {};

  var SXE = /^(.*?)[\s._-]*[Ss](\d{1,2})[\s._-]*[Ee](\d{1,3})\b(.*)$/;
  var VOD_EXT = /\.(mp4|mkv|avi|mov|m4v|wmv|flv|webm)(\?|$)/i;

  function attrs(line) {
    var out = {}, re = /([\w-]+)="([^"]*)"/g, m;
    while ((m = re.exec(line))) out[m[1].toLowerCase()] = m[2];
    return out;
  }

  // Devine le type d'une entrée M3U : live / movie / series (épisode)
  function guessKind(a, name, url, group) {
    var t = (a['tvg-type'] || a['type'] || '').toLowerCase();
    if (t === 'movie' || t === 'movies' || t === 'vod') return 'movie';
    if (t === 'series' || t === 'serie') return 'episode';
    if (t === 'live') return 'live';
    if (/\/series\//i.test(url) || SXE.test(name)) return 'episode';
    if (/\/movie\//i.test(url) || VOD_EXT.test(url)) return 'movie';
    var g = util.norm(group);
    if (/^(series?|tv shows)\b|\|\s*series?/.test(g)) return 'episode';
    if (/^(films?|movies?|vod)\b/.test(g)) return 'movie';
    return 'live';
  }

  /**
   * Parse un M3U étendu.
   * Retour : {epgUrl, live:Item[], movies:Item[], series:Item[] (avec _episodes), categories:Category[]}
   */
  parsers.m3u = function (text, sourceId) {
    var lines = text.split(/\r?\n/);
    var res = { epgUrl: null, live: [], movies: [], series: [], categories: [] };
    var cats = {}, seriesMap = {}, cur = null, num = 0;
    var head = lines[0] || '';
    if (/^#EXTM3U/.test(head)) {
      var ha = attrs(head);
      res.epgUrl = ha['url-tvg'] || ha['x-tvg-url'] || null;
      if (res.epgUrl) res.epgUrl = res.epgUrl.split(',')[0];
    }
    function cat(kind, name) {
      name = name || 'Autres';
      var id = sourceId + ':' + kind + ':c' + util.hash(name);
      if (!cats[id]) { cats[id] = { id: id, kind: kind, name: name, sourceId: sourceId }; res.categories.push(cats[id]); }
      return id;
    }
    for (var i = 0; i < lines.length; i++) {
      var l = lines[i].trim();
      if (!l) continue;
      if (l.indexOf('#EXTINF') === 0) {
        var a = attrs(l);
        var comma = l.lastIndexOf('",');
        var name = comma >= 0 ? l.slice(comma + 2) : l.slice(l.indexOf(',') + 1);
        cur = { a: a, name: (name || a['tvg-name'] || '').trim(), group: a['group-title'] || '' };
      } else if (l.indexOf('#EXTGRP:') === 0 && cur) {
        cur.group = cur.group || l.slice(8).trim();
      } else if (l[0] !== '#' && cur) {
        var url = l, kind = guessKind(cur.a, cur.name, url, cur.group);
        var logo = cur.a['tvg-logo'] || '';
        if (kind === 'live') {
          num++;
          var chno = parseInt(cur.a['tvg-chno'], 10);
          res.live.push({
            id: sourceId + ':live:' + util.hash(url), kind: 'live', sourceId: sourceId, name: cur.name, logo: logo,
            categoryId: cat('live', cur.group), url: url, num: chno > 0 ? chno : num,
            epgId: cur.a['tvg-id'] || cur.a['tvg-name'] || cur.name
          });
        } else if (kind === 'movie') {
          var ym = cur.name.match(/\((\d{4})\)\s*$/);
          res.movies.push({
            id: sourceId + ':movie:' + util.hash(url), kind: 'movie', sourceId: sourceId, name: cur.name, logo: logo,
            categoryId: cat('movie', cur.group), url: url, year: ym ? +ym[1] : undefined,
            genres: genresFromGroup(cur.group), added: i // ordre de la playlist comme approximation
          });
        } else {
          var m = cur.name.match(SXE);
          var sname = m ? m[1].trim() : cur.name, season = m ? +m[2] : 1, ep = m ? +m[3] : 1;
          var sid = sourceId + ':series:' + util.hash(util.norm(sname));
          var s = seriesMap[sid];
          if (!s) {
            s = seriesMap[sid] = { id: sid, kind: 'series', sourceId: sourceId, name: sname, logo: logo,
              categoryId: cat('series', cur.group), genres: genresFromGroup(cur.group), added: i, _episodes: [] };
            res.series.push(s);
          }
          s.added = i;
          s._episodes.push({
            // L'URL seule ne suffit pas : certaines playlists réutilisent un même fichier pour plusieurs épisodes
            id: sourceId + ':episode:' + util.hash(url + '|' + sid + '|' + season + '|' + ep), kind: 'episode', sourceId: sourceId, seriesId: sid,
            name: (m && m[4] && m[4].replace(/^[\s:-]+/, '')) || cur.name, logo: logo, url: url, season: season, episode: ep
          });
        }
        cur = null;
      }
    }
    // La position dans la playlist sert de date d'ajout relative (fin = plus récent)
    var n = lines.length || 1, now = Date.now();
    res.movies.concat(res.series).forEach(function (it) { it.added = now - (n - it.added) * 1000; });
    return res;
  };

  function genresFromGroup(g) {
    var parts = String(g || '').split(/[|\/]/).map(function (s) { return s.trim(); }).filter(Boolean);
    if (parts.length > 1) parts.shift(); // "Films | Action" → ["Action"]
    // "Films Enfants" → ["Enfants"]
    return parts.map(function (p) { return p.replace(/^(films?|s[ée]ries?|movies?|vod)\s+/i, ''); }).filter(Boolean);
  }

  // Regroupe les épisodes M3U d'une série en SeriesInfo
  parsers.seriesInfoFromEpisodes = function (seriesId, episodes) {
    var bySeason = {};
    episodes.forEach(function (e) { (bySeason[e.season] = bySeason[e.season] || []).push(e); });
    return {
      seriesId: seriesId,
      seasons: Object.keys(bySeason).map(Number).sort(function (a, b) { return a - b; }).map(function (n) {
        return { num: n, episodes: bySeason[n].sort(function (a, b) { return a.episode - b.episode; }) };
      })
    };
  };

  // "20261203200000 +0100" → ms
  function xmltvDate(s) {
    var m = String(s).match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?\s*([+-]\d{4})?/);
    if (!m) return 0;
    var t = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0));
    if (m[7]) {
      var sign = m[7][0] === '-' ? -1 : 1;
      t -= sign * (parseInt(m[7].slice(1, 3), 10) * 60 + parseInt(m[7].slice(3, 5), 10)) * 60000;
    }
    return t;
  }
  parsers.xmltvDate = xmltvDate;

  function decode(s) {
    return String(s).replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, function (_, d) { return String.fromCharCode(+d); })
      .replace(/&amp;/g, '&').trim();
  }

  /**
   * Parse XMLTV par expressions régulières (plus léger que DOMParser sur de gros fichiers).
   * opts.from/opts.to (ms) : fenêtre conservée ; opts.ids : {epgId:true} pour ne garder que les chaînes connues.
   * Retour : {channels:{id:name}, progs:{channelId:[{start,stop,title,desc}]}}
   */
  parsers.xmltv = function (text, opts) {
    opts = opts || {};
    var from = opts.from || 0, to = opts.to || Infinity, ids = opts.ids || null;
    var out = { channels: {}, progs: {} };
    var reCh = /<channel\s+id="([^"]*)"[^>]*>([\s\S]*?)<\/channel>/g, m;
    while ((m = reCh.exec(text))) {
      var dn = m[2].match(/<display-name[^>]*>([\s\S]*?)<\/display-name>/);
      out.channels[decode(m[1])] = dn ? decode(dn[1]) : m[1];
    }
    var reP = /<programme\s+([^>]*)>([\s\S]*?)<\/programme>/g;
    while ((m = reP.exec(text))) {
      var a = attrs(m[1]);
      var ch = decode(a.channel || '');
      if (ids && !ids[ch]) continue;
      var start = xmltvDate(a.start), stop = xmltvDate(a.stop);
      if (stop < from || start > to) continue;
      var ti = m[2].match(/<title[^>]*>([\s\S]*?)<\/title>/);
      var de = m[2].match(/<desc[^>]*>([\s\S]*?)<\/desc>/);
      (out.progs[ch] = out.progs[ch] || []).push({ start: start, stop: stop, title: ti ? decode(ti[1]) : '', desc: de ? decode(de[1]) : '' });
    }
    Object.keys(out.progs).forEach(function (k) { out.progs[k].sort(function (x, y) { return x.start - y.start; }); });
    return out;
  };

  IPTV.parsers = parsers;
})(window.IPTV);


/* ---- data/xtream.js ---- */
(function (IPTV) {
  'use strict';
  var util = IPTV.util;

  function base(src) {
    var s = String(src.server || '').trim().replace(/\/+$/, '');
    if (!/^https?:\/\//i.test(s)) s = 'http://' + s;
    return s;
  }
  function api(src, action, extra) {
    var u = base(src) + '/player_api.php?username=' + encodeURIComponent(src.username) + '&password=' + encodeURIComponent(src.password);
    if (action) u += '&action=' + action;
    if (extra) Object.keys(extra).forEach(function (k) { u += '&' + k + '=' + encodeURIComponent(extra[k]); });
    return util.fetchJSON(u, 60000);
  }
  function arr(x) { return Array.isArray(x) ? x : (x && typeof x === 'object' ? Object.keys(x).map(function (k) { return x[k]; }) : []); }
  function splitList(s) {
    return String(s || '').split(/\s*[,\/|]\s*/).map(function (x) { return x.trim(); }).filter(Boolean);
  }
  function rating(r) { var n = parseFloat(r); return isNaN(n) ? undefined : (n > 10 ? n / 10 : n); }
  function toMs(t) { var n = parseInt(t, 10); return n ? n * 1000 : undefined; }

  var xtream = {};

  xtream.streamUrl = function (src, kind, id, ext) {
    var b = base(src), u = encodeURIComponent(src.username), p = encodeURIComponent(src.password);
    if (kind === 'live') return b + '/live/' + u + '/' + p + '/' + id + '.' + (ext || 'ts');
    if (kind === 'movie') return b + '/movie/' + u + '/' + p + '/' + id + '.' + (ext || 'mp4');
    return b + '/series/' + u + '/' + p + '/' + id + '.' + (ext || 'mp4');
  };

  xtream.epgUrl = function (src) {
    return base(src) + '/xmltv.php?username=' + encodeURIComponent(src.username) + '&password=' + encodeURIComponent(src.password);
  };

  // Même forme de retour que parsers.m3u
  xtream.load = function (src) {
    var sid = src.id;
    return api(src, null).then(function (info) {
      if (info && info.user_info && String(info.user_info.auth) === '0') throw new Error('Identifiants refusés');
      // Abonnement expiré, suspendu… : message clair plutôt qu'une liste vide
      var stt = info && info.user_info && info.user_info.status;
      if (stt && !/^active$/i.test(String(stt))) throw new Error('Compte IPTV : ' + stt);
      return Promise.all([
        api(src, 'get_live_categories'), api(src, 'get_live_streams'),
        api(src, 'get_vod_categories'), api(src, 'get_vod_streams'),
        api(src, 'get_series_categories'), api(src, 'get_series')
      ]);
    }).then(function (r) {
      var res = { epgUrl: xtream.epgUrl(src), live: [], movies: [], series: [], categories: [] };
      function cats(kind, list) {
        arr(list).forEach(function (c) {
          res.categories.push({ id: sid + ':' + kind + ':c' + c.category_id, kind: kind, name: c.category_name, sourceId: sid });
        });
      }
      cats('live', r[0]); cats('movie', r[2]); cats('series', r[4]);
      arr(r[1]).forEach(function (s, i) {
        res.live.push({ id: sid + ':live:' + s.stream_id, kind: 'live', sourceId: sid, streamId: s.stream_id, name: s.name,
          logo: s.stream_icon || '', categoryId: sid + ':live:c' + s.category_id, num: +s.num || i + 1,
          epgId: s.epg_channel_id || s.name, url: xtream.streamUrl(src, 'live', s.stream_id, 'ts') });
      });
      arr(r[3]).forEach(function (s) {
        res.movies.push({ id: sid + ':movie:' + s.stream_id, kind: 'movie', sourceId: sid, streamId: s.stream_id, name: s.name,
          logo: s.stream_icon || '', categoryId: sid + ':movie:c' + s.category_id, rating: rating(s.rating), added: toMs(s.added),
          ext: s.container_extension, url: xtream.streamUrl(src, 'movie', s.stream_id, s.container_extension),
          genres: splitList(s.genre), year: parseInt(s.year, 10) || undefined });
      });
      arr(r[5]).forEach(function (s) {
        res.series.push({ id: sid + ':series:' + s.series_id, kind: 'series', sourceId: sid, streamId: s.series_id, name: s.name,
          logo: s.cover || '', categoryId: sid + ':series:c' + s.category_id, rating: rating(s.rating),
          added: toMs(s.last_modified), genres: splitList(s.genre), cast: splitList(s.cast).slice(0, 8),
          director: s.director || undefined, plot: s.plot || undefined,
          year: parseInt(String(s.releaseDate || s.release_date || '').slice(0, 4), 10) || undefined });
      });
      return res;
    });
  };

  // youtube_trailer : identifiant seul ou URL complète selon les serveurs → identifiant YouTube
  function ytId(v) {
    var s = String(v || '').trim();
    if (!s) return undefined;
    var m = s.match(/(?:v=|youtu\.be\/|embed\/)([\w-]{11})/);
    if (m) return m[1];
    return /^[\w-]{11}$/.test(s) ? s : undefined;
  }
  xtream._ytId = ytId;

  xtream.vodInfo = function (src, item) {
    return api(src, 'get_vod_info', { vod_id: item.streamId }).then(function (r) {
      var i = (r && r.info) || {};
      return {
        plot: i.plot || i.description, genres: splitList(i.genre), cast: splitList(i.cast || i.actors).slice(0, 8),
        director: i.director || undefined, rating: rating(i.rating), year: parseInt(String(i.releasedate || i.release_date || '').slice(0, 4), 10) || undefined,
        duration: parseInt(i.duration_secs, 10) || undefined, backdrop: (i.backdrop_path && i.backdrop_path[0]) || undefined,
        logo: item.logo || i.movie_image || i.cover_big,
        poster: i.movie_image || i.cover_big || undefined, // affiche de la fiche (secours si la liste n'en a pas)
        trailer: ytId(i.youtube_trailer)
      };
    });
  };

  xtream.seriesInfo = function (src, series) {
    return api(src, 'get_series_info', { series_id: series.streamId }).then(function (r) {
      var eps = (r && r.episodes) || {};
      var info = (r && r.info) || {};
      var seasons = Object.keys(eps).map(Number).filter(function (n) { return !isNaN(n); }).sort(function (a, b) { return a - b; }).map(function (n) {
        return {
          num: n,
          episodes: arr(eps[n]).map(function (e) {
            var ei = e.info || {};
            return { id: src.id + ':episode:' + e.id, kind: 'episode', sourceId: src.id, seriesId: series.id, streamId: e.id,
              name: e.title, season: n, episode: +e.episode_num || 0, logo: ei.movie_image || series.logo,
              dur: parseInt(ei.duration_secs, 10) || undefined, plot: ei.plot,
              url: xtream.streamUrl(src, 'series', e.id, e.container_extension) };
          }).sort(function (a, b) { return a.episode - b.episode; })
        };
      });
      return {
        seriesId: series.id, seasons: seasons,
        meta: { plot: info.plot, genres: splitList(info.genre), cast: splitList(info.cast).slice(0, 8), director: info.director || undefined,
          rating: rating(info.rating), backdrop: (info.backdrop_path && info.backdrop_path[0]) || undefined,
          poster: info.cover || info.cover_big || undefined, trailer: ytId(info.youtube_trailer) }
      };
    });
  };

  IPTV.xtream = xtream;
})(window.IPTV);


/* ---- data/channels.js ---- */
(function (IPTV) {
  'use strict';
  var util = IPTV.util;

  /*
   * Regroupement des chaînes en direct présentes en plusieurs qualités (« TF1 HD », « TF1 FHD », « TF1 4K HEVC »…),
   * éventuellement dans des catégories différentes, en une seule chaîne.
   * - parse(name) : qualité reconnue + nom de base + clé de regroupement (préfixe pays inclus : « FR| » ≠ « BE| »).
   * - group(live) : liste affichée ; une chaîne en une seule version reste l'objet d'origine (ids inchangés),
   *   un groupe = {id:'g:'+source+':'+clé, variants:[chaînes d'origine], categoryIds:[…], …}.
   * - pick(group) : version à lire selon la qualité choisie pour cette chaîne, sinon la qualité par défaut.
   * Réglages (settings) : groupQualities (true par défaut), liveQuality ('best'|'4K'|'FHD'|'HD'|'SD'),
   * chanQuality {groupId: libellé de version} (choix fait dans le lecteur).
   */
  var RANK = { '4K': 4, FHD: 3, HD: 2, SD: 1 };
  // Petites capitales / exposants fréquents dans les playlists (ᴴᴰ est déjà ramené à HD par NFKC)
  var SMALL = { 'ʜ': 'H', 'ᴅ': 'D', 'ғ': 'F', 'ꜰ': 'F', 'ꜱ': 'S', 'ᴋ': 'K', 'ᴜ': 'U', 'ᴠ': 'V', 'ᴇ': 'E', 'ᴄ': 'C', 'ʀ': 'R', 'ᴀ': 'A', 'ᴡ': 'W' };

  var TAGS = [
    { re: /^(4K|UHD|2160P?|8K)$/, q: '4K' },
    { re: /^(FHD|1080P?|1080I)$/, q: 'FHD' },
    { re: /^(HD|720P?|HQ)$/, q: 'HD' },
    { re: /^(SD|480P?|576P?|LQ|LOW)$/, q: 'SD' },
    { re: /^(HEVC|H265|H\.265|X265)$/, c: 'HEVC' },
    { re: /^(H264|H\.264|X264|AVC)$/, c: '' },
    { re: /^(50|60|25|30)FPS$|^FPS(50|60)$/, f: true },
    { re: /^(HDR|HDR10|DOLBY|RAW|BACKUP|BK|ALT|MULTI|ᴿᴬᵂ)$/, x: true }
  ];

  // Codes seuls (pas « France », qui fait partie de noms comme « France 2 »)
  var COUNTRY = /^(FR|FRA|BE|BEL|CH|LU|LUX|CA|QC|MA|DZ|TN|AFR|VIP|TNT)$/;

  function clean(s) {
    s = String(s || '');
    try { s = s.normalize('NFKC'); } catch (e) { /* ancien moteur */ }
    return s.replace(/[ʜᴅғꜰꜱᴋᴜᴠᴇᴄʀᴀᴡ]/g, function (c) { return SMALL[c] || c; })
      .replace(/[◉●○◎★☆✓✔✅►▶•♦◆■□▪⚡🔴🟢]/g, ' '); // décorations
  }

  function parse(name) {
    var s = clean(name).trim(), prefix = '', pm, guard = 0;
    // Préfixes successifs « |FR| », « FR: », « [4K] », « FR - » (codes pays ou qualité) : retirés du nom
    while (guard++ < 4 && (pm = s.match(/^\s*[|[(]?\s*([A-Za-z0-9]{2,8})\s*[|\]):]\s*/) || s.match(/^\s*([A-Z]{2,3})\s+-\s+/))) {
      var tok = pm[1].toUpperCase(), isTag = TAGS.some(function (g) { return g.re.test(tok); });
      if (!prefix && !isTag) prefix = tok;
      s = s.slice(pm[0].length) + (isTag ? ' ' + tok : ''); // une qualité en préfixe (« |4K| ») est analysée comme les autres
    }
    s = s.replace(/\b([HX])\.26([45])\b/gi, '$126$2'); // « H.265 » : un seul jeton
    var qual = '', codec = '', fps = '', extra = [];
    // Jetons séparés par espaces / ponctuation ; les crochets « [FHD] » « (4K) » sont des jetons comme les autres
    var kept = s.split(/[\s|[\]()_\-–:.]+/).filter(function (tok) {
      if (!tok) return false;
      var T = tok.toUpperCase();
      for (var i = 0; i < TAGS.length; i++) {
        var g = TAGS[i];
        if (!g.re.test(T)) continue;
        if (g.q) { if (!qual || RANK[g.q] > RANK[qual]) qual = g.q; } else if (g.c !== undefined) { if (g.c) codec = g.c; } else if (g.f) fps = T.replace(/\D/g, '') + 'FPS'; else extra.push(T);
        return false;
      }
      return true;
    });
    // Codes pays au début ou à la fin (« FR TF1 », « TF1 [FR] ») : pas dans la clé, une même chaîne FR/BE est regroupée
    while (kept.length > 1 && COUNTRY.test(kept[0].toUpperCase())) { if (!prefix) prefix = kept[0].toUpperCase(); kept.shift(); }
    while (kept.length > 1 && COUNTRY.test(kept[kept.length - 1].toUpperCase())) kept.pop();
    var base = kept.join(' ').trim() || s.trim();
    var key = util.norm(base).replace(/[^a-z0-9+]/g, '');
    var label = [qual, codec, fps].concat(extra).filter(Boolean).join(' ');
    return { prefix: prefix, base: base, quality: qual, rank: qual ? RANK[qual] : 2, codec: codec, label: label, key: key,
      display: base };
  }

  // Analyse mémorisée hors de l'objet (le catalogue est sauvegardé tel quel dans IndexedDB)
  var parsed = new WeakMap();
  function q(ch) {
    var p = parsed.get(ch);
    if (!p) { p = parse(ch.name); parsed.set(ch, p); }
    return p;
  }

  function settings() { return IPTV.store.get('settings', {}) || {}; }

  var channels = { _parse: parse, RANK: RANK };

  channels.enabled = function () { return settings().groupQualities !== false; };

  /** Liste affichée à partir des chaînes d'origine (ordre et numéros conservés : position de la 1re version) */
  channels.group = function (live, force) {
    if (!force && !channels.enabled()) return live;
    var groups = {}, order = [];
    live.forEach(function (ch) {
      var p = q(ch);
      var k = ch.sourceId + ':' + p.key;
      if (!p.key) k = ch.id; // nom vide après nettoyage : pas de regroupement
      var g = groups[k];
      if (!g) { g = groups[k] = { k: k, list: [] }; order.push(g); }
      g.list.push(ch);
    });
    return order.map(function (g) {
      if (g.list.length === 1) return g.list[0];
      var vs = g.list.slice().sort(function (a, b) { return q(b).rank - q(a).rank || (q(a).codec ? 1 : 0) - (q(b).codec ? 1 : 0); });
      // Libellés uniques (« FHD », « FHD (2) »…) ; sans qualité indiquée : « Standard »
      var seen = {};
      vs.forEach(function (v) {
        var l = q(v).label || 'Standard';
        seen[l] = (seen[l] || 0) + 1;
        v._label = seen[l] > 1 ? l + ' (' + seen[l] + ')' : l;
      });
      var first = g.list[0], cats = [], epgIds = [];
      g.list.forEach(function (v) {
        if (cats.indexOf(v.categoryId) < 0) cats.push(v.categoryId);
        if (v.epgId && epgIds.indexOf(v.epgId) < 0) epgIds.push(v.epgId);
      });
      return {
        id: 'g:' + g.k, kind: 'live', grouped: true, sourceId: first.sourceId, name: q(first).display,
        logo: (vs.filter(function (v) { return v.logo; })[0] || first).logo || '',
        categoryId: first.categoryId, categoryIds: cats, num: first.num,
        epgId: epgIds[0], epgIds: epgIds, variants: vs, url: vs[0].url
      };
    });
  };

  /** Version à lire : choix mémorisé pour ce groupe, sinon qualité par défaut (la plus proche en dessous, puis au-dessus) */
  channels.pick = function (item) {
    if (!item || !item.variants) return item;
    var s = settings(), vs = item.variants;
    var chosen = s.chanQuality && s.chanQuality[item.id];
    if (chosen) for (var i = 0; i < vs.length; i++) if (vs[i]._label === chosen) return vs[i];
    var want = s.liveQuality && RANK[s.liveQuality];
    if (!want) return vs[0]; // « la meilleure »
    var below = vs.filter(function (v) { return q(v).rank <= want; });
    return below.length ? below[0] : vs[vs.length - 1];
  };

  /** Mémorise la version choisie pour une chaîne (null : revenir à la qualité par défaut) */
  channels.choose = function (item, label) {
    var s = settings();
    s.chanQuality = s.chanQuality || {};
    if (label) s.chanQuality[item.id] = label; else delete s.chanQuality[item.id];
    IPTV.store.set('settings', s);
  };

  IPTV.channels = channels;
})(window.IPTV);


/* ---- data/catalog.js ---- */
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


/* ---- data/epg.js ---- */
(function (IPTV) {
  'use strict';
  var util = IPTV.util;
  // EPG : fenêtre de -6 h à +30 h, indexée par epgId de chaîne. Cache IndexedDB (reconstructible).
  var progs = {};      // epgId → Prog[]
  var loadedAt = 0;
  var loading = null;

  function key(ch) {
    if (!ch) return null;
    // Chaîne regroupée (plusieurs qualités) : premier identifiant EPG de ses versions qui a des programmes
    if (ch.epgIds) for (var i = 0; i < ch.epgIds.length; i++) if (progs[ch.epgIds[i]] && progs[ch.epgIds[i]].length) return ch.epgIds[i];
    return ch.epgId || ch.name;
  }

  var epg = {};

  epg.load = function (opts) {
    opts = opts || {};
    if (loading) return loading;
    var idb = IPTV.catalog.idb;
    loading = idb.get('epg').then(function (c) {
      if (c && c.progs) { progs = c.progs; loadedAt = c.at; IPTV.bus.emit('epg:updated'); }
      var stale = Date.now() - loadedAt > 6 * 3600000;
      if (opts.force || stale) return epg.refresh();
    }).then(function () { loading = null; }, function (e) { loading = null; console.warn('[epg]', e); });
    return loading;
  };

  epg.refresh = function () {
    var urls = IPTV.catalog.epgUrls();
    if (!urls.length) return Promise.resolve();
    var ids = {};
    (IPTV.catalog.liveRaw || IPTV.catalog.live)().forEach(function (c) { if (c.epgId) ids[c.epgId] = true; });
    var now = Date.now(), from = now - 6 * 3600000, to = now + 30 * 3600000;
    return Promise.all(urls.map(function (u) {
      return util.fetchText(u, 120000).then(function (t) {
        return IPTV.parsers.xmltv(t, { from: from, to: to, ids: ids });
      }, function (e) { console.warn('[epg] ' + u, e); return null; });
    })).then(function (rs) {
      var np = {};
      rs.forEach(function (r) {
        if (!r) return;
        Object.keys(r.progs).forEach(function (k) { if (!np[k] || !np[k].length) np[k] = r.progs[k]; });
      });
      if (!Object.keys(np).length) return;
      progs = np; loadedAt = Date.now();
      IPTV.bus.emit('epg:updated');
      return IPTV.catalog.idb.set('epg', { progs: progs, at: loadedAt });
    });
  };

  epg.range = function (ch, from, to) {
    return (progs[key(ch)] || []).filter(function (p) { return p.stop > from && p.start < to; });
  };

  epg.now = function (ch, at) {
    at = at || Date.now();
    var l = progs[key(ch)] || [];
    for (var i = 0; i < l.length; i++) if (l[i].start <= at && l[i].stop > at) return l[i];
    return null;
  };

  epg.next = function (ch, at) {
    at = at || Date.now();
    var l = progs[key(ch)] || [];
    for (var i = 0; i < l.length; i++) if (l[i].start > at) return l[i];
    return null;
  };

  // Recherche dans les titres des programmes à venir ou en cours
  epg.search = function (q) {
    q = util.norm(q);
    var out = [], now = Date.now();
    if (q.length < 2) return out;
    IPTV.catalog.live().forEach(function (ch) {
      (progs[key(ch)] || []).forEach(function (p) {
        if (p.stop < now) return;
        if ((p._n || (p._n = util.norm(p.title))).indexOf(q) >= 0) out.push({ prog: p, channel: ch });
      });
    });
    return out.sort(function (a, b) { return a.prog.start - b.prog.start; });
  };

  epg._set = function (p) { progs = p; };

  IPTV.epg = epg;
})(window.IPTV);


/* ---- data/artwork.js ---- */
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
  function tmdbKey() { return (settings().tmdbKey || '').trim(); }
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


/* ---- data/trending.js ---- */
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


/* ---- core/profiles.js ---- */
(function (IPTV) {
  'use strict';
  var store = IPTV.store, util = IPTV.util;
  var currentId = null;

  function all() { return store.get('profiles', []) || []; }
  function save(list) { store.set('profiles', list); }

  var profiles = {};

  profiles.list = function () { return all(); };
  profiles.get = function (id) { return all().filter(function (p) { return p.id === id; })[0] || null; };

  profiles.create = function (o) {
    var p = { id: util.uid(), name: String(o.name || 'Profil').slice(0, 20), avatar: o.avatar || 'fox',
      type: o.type === 'kid' ? 'kid' : 'adult', pin: o.pin || null, likes: Array.isArray(o.likes) ? o.likes.slice() : [],
      created: Date.now() };
    var list = all(); list.push(p); save(list);
    IPTV.bus.emit('profiles:changed');
    return p;
  };

  profiles.update = function (id, patch) {
    var list = all().map(function (p) {
      if (p.id !== id) return p;
      ['name', 'avatar', 'type', 'pin', 'likes'].forEach(function (k) { if (patch[k] !== undefined) p[k] = patch[k]; });
      p.updated = Date.now(); // synchronisation : la version la plus récente gagne
      return p;
    });
    save(list);
    IPTV.bus.emit('profiles:changed');
  };

  // Styles aimés (ids de IPTV.genres) du profil courant ou donné
  profiles.likes = function (id) {
    var p = id ? profiles.get(id) : profiles.current();
    return p && Array.isArray(p.likes) ? p.likes : [];
  };
  profiles.setLikes = function (id, likes) { profiles.update(id, { likes: (likes || []).slice() }); };

  // Supprime le profil et toutes ses données
  profiles.remove = function (id) {
    save(all().filter(function (p) { return p.id !== id; }));
    store.keys().forEach(function (k) { if (k.indexOf('p.' + id + '.') === 0) store.del(k); });
    if (currentId === id) currentId = null;
    if (store.get('lastProfile') === id) store.del('lastProfile');
    // Synchronisation : la suppression doit aussi s'appliquer sur l'autre TV
    var dead = store.get('sync.deleted', {}) || {};
    dead[id] = Date.now();
    store.set('sync.deleted', dead);
    IPTV.bus.emit('profiles:changed');
  };

  profiles.current = function () { return currentId ? profiles.get(currentId) : null; };
  profiles.currentId = function () { return currentId; };

  profiles.select = function (id) {
    currentId = id;
    if (id) store.set('lastProfile', id);
    var p = profiles.current();
    if (document.body) document.body.classList.toggle('kid', !!(p && p.type === 'kid'));
    IPTV.bus.emit('profile:selected', p);
  };

  profiles.checkPin = function (id, pin) {
    var p = profiles.get(id);
    return !!p && (!p.pin || String(p.pin) === String(pin));
  };

  profiles.parentPin = {
    isSet: function () { return !!store.get('parentPin'); },
    set: function (pin) { store.set('parentPin', String(pin)); },
    check: function (pin) { var s = store.get('parentPin'); return !s || String(s) === String(pin); }
  };

  // Données par profil : clé "p.<id>.<nom>"
  profiles.key = function (name, id) { return 'p.' + (id || currentId) + '.' + name; };
  profiles.data = function (name, def) { return currentId ? store.get(profiles.key(name), def) : def; };
  profiles.setData = function (name, val) { if (currentId) store.set(profiles.key(name), val); };

  profiles.favs = function () { return profiles.data('favs', []) || []; };
  /*
   * Favoris liés entre playlists : favKeys {id: clé de contenu} (IPTV.catalog.contentKey) mémorise l'œuvre
   * de chaque favori, pour la retrouver dans une autre playlist (autre id).
   */
  function favKeys() { return profiles.data('favKeys', {}) || {}; }
  function ck(id) { var C = IPTV.catalog; return C && C.contentKey ? C.contentKey(id) : ''; }
  // Un favori peut être mémorisé sous un autre id du même élément (version d'une chaîne regroupée ↔ groupe, autre playlist)
  function sameItem(favId, itemId, keys) {
    if (favId === itemId) return true;
    var C = IPTV.catalog, it = C && C.byId(itemId);
    if (it && C.byId(favId) === it) return true;
    var k = keys && keys[favId];
    return !!k && k === ck(itemId);
  }
  /** Élément de la playlist affichée pour ce favori (même id, sinon même œuvre) */
  profiles.favItem = function (favId) {
    var C = IPTV.catalog;
    if (!C) return null;
    var it = C.byId(favId), k = !it && favKeys()[favId];
    return it || (k ? C.byContentKey(k) : null) || null;
  };
  profiles.isFav = function (itemId) {
    var keys = favKeys();
    return profiles.favs().some(function (f) { return sameItem(f, itemId, keys); });
  };
  profiles.toggleFav = function (itemId) {
    var keys = favKeys(), f = profiles.favs(), had = f.some(function (x) { return sameItem(x, itemId, keys); });
    var del = profiles.data('favsDel', {}) || {}; // retraits datés : la synchro fusionne les listes sans ressusciter ce qu'on retire
    if (had) {
      f = f.filter(function (x) { if (sameItem(x, itemId, keys)) { del[x] = Date.now(); delete keys[x]; return false; } return true; });
    } else {
      f.unshift(itemId);
      delete del[itemId];
      var k = ck(itemId);
      if (k) keys[itemId] = k;
    }
    profiles.setData('favs', f);
    profiles.setData('favKeys', keys);
    profiles.setData('favsDel', del);
    profiles.setData('favsAt', Date.now());
    IPTV.bus.emit('favs:changed', itemId);
    return !had;
  };
  // Anciens favoris sans clé : complétés quand leur playlist est affichée (tous les profils)
  profiles.backfillFavKeys = function () {
    var n = 0;
    all().forEach(function (p) {
      var f = store.get(profiles.key('favs', p.id), []) || [], kk = profiles.key('favKeys', p.id);
      var keys = store.get(kk, {}) || {}, changed = false;
      f.forEach(function (id) { if (!keys[id]) { var k = ck(id); if (k) { keys[id] = k; changed = true; n++; } } });
      if (changed) store.set(kk, keys);
    });
    return n;
  };
  var bfTimer = null; // hors du chemin de démarrage
  IPTV.bus.on('catalog:updated', function () { clearTimeout(bfTimer); bfTimer = setTimeout(profiles.backfillFavKeys, 3000); });

  IPTV.profiles = profiles;
})(window.IPTV);


/* ---- core/kids.js ---- */
(function (IPTV) {
  'use strict';
  var util = IPTV.util, store = IPTV.store;

  // Mot entier (ou début de mot) pour éviter « hot » → « hotel »
  function hasWord(text, word) {
    var i = text.indexOf(word);
    while (i >= 0) {
      var before = i === 0 ? ' ' : text[i - 1];
      var after = text[i + word.length] === undefined ? ' ' : text[i + word.length];
      if (!/[a-z0-9]/.test(before) && (!/[a-z0-9]/.test(after) || word.length >= 5)) return true;
      i = text.indexOf(word, i + 1);
    }
    return false;
  }

  var kids = {};

  // Le profil courant est-il un profil Enfant ?
  kids.active = function () {
    var p = IPTV.profiles && IPTV.profiles.current();
    return !!(p && p.type === 'kid');
  };

  kids.matches = function (name) {
    var n = util.norm(name).replace(/[|_\-\/]+/g, ' ');
    var kw = IPTV.kidsKeywords || { include: [], exclude: [] };
    if (kw.exclude.some(function (w) { return hasWord(n, w); })) return false;
    return kw.include.some(function (w) { return hasWord(n, w); });
  };

  // Présélection automatique par mots-clés (toutes sources, tous types)
  kids.autoSelect = function () {
    var out = [];
    ['live', 'movie', 'series'].forEach(function (k) {
      IPTV.catalog.allCategories(k).forEach(function (c) { if (kids.matches(c.name)) out.push(c.id); });
    });
    return out;
  };

  // Liste effective : réglage parent s'il existe, sinon présélection automatique
  kids.allowedList = function () {
    var s = store.get('settings', {}) || {};
    return Array.isArray(s.kidCats) ? s.kidCats : kids.autoSelect();
  };

  var cache = null, cacheAt = 0;
  kids.allowed = function (catId) {
    if (!cache || Date.now() - cacheAt > 2000) { cache = {}; kids.allowedList().forEach(function (id) { cache[id] = true; }); cacheAt = Date.now(); }
    return !!cache[catId];
  };

  kids.setAllowed = function (ids) {
    var s = store.get('settings', {}) || {};
    s.kidCats = ids;
    store.set('settings', s);
    cache = null;
  };

  kids.resetAuto = function () { kids.setAllowed(null); };

  IPTV.kids = kids;
})(window.IPTV);


/* ---- core/watch.js ---- */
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


/* ---- core/newcontent.js ---- */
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


/* ---- core/reco.js ---- */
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

  // Traits mémorisés par objet du catalogue (vidés quand la playlist est rechargée) : util.norm est coûteux sur TV
  var traitCache = null, traitSrc = null;
  function traits(it) {
    if (!it) return [];
    var src = IPTV.catalog.movies();
    if (!traitCache || traitSrc !== src) { traitCache = new WeakMap(); traitSrc = src; }
    var t = traitCache.get(it);
    if (!t) { t = computeTraits(it); traitCache.set(it, t); }
    return t;
  }

  function computeTraits(it) {
    var t = [];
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

  // Langue des suggestions (Paramètres → Catégories) : 'fr' par défaut = pas de titre marqué dans une autre langue
  function frOnly() { return ((IPTV.store.get('settings', {}) || {}).recoLang || 'fr') === 'fr'; }

  function pool() {
    var C = IPTV.catalog, list = C.items('movie').concat(C.items('series'));
    if (frOnly() && IPTV.genres && IPTV.genres.lang) list = list.filter(function (it) { return IPTV.genres.lang(it) !== 'other'; });
    return list;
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
    P.favs().forEach(function (id) { add(P.favItem(id), 1.5); });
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

  function score(it, t, a) {
    var s = a === undefined ? affinity(it, t) : a;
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
    // Styles choisis : choix explicite, aussi fort que l'historique. Sans ce coup de pouce, un style jamais regardé
    // reste sous le seuil dès que le profil a un historique (+1,5 face à des goûts accumulés) et « Mes goûts » ne change rien.
    var liked = IPTV.profiles.likes ? IPTV.profiles.likes() : [];
    if (liked.length && IPTV.genres) {
      var lk = {};
      liked.forEach(function (id) { lk[id] = true; });
      cands.forEach(function (x) {
        if (IPTV.genres.match(x.it).some(function (id) { return lk[id]; })) x.a += maxA;
      });
    }
    var scored = cands.filter(function (x) { return x.a > 0 && x.a >= maxA * 0.2; })
      .map(function (x) { x.s = x.a * (1 + (score(x.it, t, x.a) - x.a)); return x; })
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
        .map(function (it) { return { it: it, a: affinity(it, t) }; })
        .filter(function (x) { return x.a > 0.35; }) // au moins un trait en commun significatif
        .map(function (x) { x.s = score(x.it, t, x.a); return x; })
        .sort(function (a, b) { return b.s - a.s; })
        .slice(0, 20).map(function (x) { return x.it; });
      if (items.length >= 3) {
        items.forEach(function (it) { used[it.id] = true; });
        rows.push({ title: src.name, source: src, items: items });
      }
    }
    return rows;
  };

  // Résultats mémorisés tant que rien ne change (profil, historique, favoris, goûts, catégories, playlist) :
  // l'accueil recalcule ses rangées à chaque retour, le calcul complet prend plusieurs secondes sur TV.
  var memo = {};
  function stateKey() {
    var P = IPTV.profiles, s = IPTV.store.get('settings', {}) || {};
    return [P.currentId(), IPTV.kids && IPTV.kids.active() ? 'k' : '',
      IPTV.watch.history().map(function (e) { return e.itemId + ':' + (e.updated || 0) + (e.done ? 'd' : ''); }).join(','),
      P.favs().join(','), P.likes ? P.likes().join(',') : '',
      JSON.stringify(s.hiddenCats || null), JSON.stringify(s.catOrder || null), JSON.stringify(s.kidCats || null), s.recoLang || 'fr'].join('|');
  }
  function memoize(name, fn) {
    return function (n) {
      var key = stateKey() + '|' + n, m = memo[name];
      if (m && m.key === key && m.movies === IPTV.catalog.movies() && m.series === IPTV.catalog.series()) return m.val.slice();
      var val = fn(n);
      memo[name] = { key: key, movies: IPTV.catalog.movies(), series: IPTV.catalog.series(), val: val };
      return val.slice();
    };
  }
  reco.recommended = memoize('recommended', reco.recommended);
  reco.becauseYouWatched = memoize('because', reco.becauseYouWatched);

  reco.recentlyAdded = function (n) {
    return pool().filter(function (it) { return it.added; })
      .sort(function (a, b) { return b.added - a.added; }).slice(0, n || 30);
  };

  IPTV.reco = reco;
})(window.IPTV);


/* ---- core/sync.js ---- */
(function (IPTV) {
  'use strict';
  /*
   * Synchronisation locale entre TV (même Wi-Fi). Le Chromecast (coquille Android) sert de relais :
   * il garde un document partagé (GET/POST http://<relais>:8790/sync, révision optimiste). Chaque TV :
   * lit le document, le fusionne avec ses données, applique le résultat chez elle, renvoie le résultat.
   * Fusion (pure, testée) : par profil, chaque entrée de suivi garde la plus récente (`updated`), les favoris
   * la liste modifiée en dernier (`favsAt`), les profils leur version la plus récente ; les profils supprimés
   * restent supprimés (pierres tombales). Ni identifiants IPTV ni codes PIN dans le document.
   */
  var store = IPTV.store, bus = IPTV.bus;
  var PORT = 8790;
  var DOC_V = 1;
  var META_KEYS = ['id', 'name', 'avatar', 'type', 'likes', 'created', 'updated'];

  function obj(x) { return x && typeof x === 'object' ? x : {}; }
  function ts(x) { return Number(x) || 0; }

  // ---------- fusion pure ----------
  function mergeWatch(a, b) {
    var out = {};
    Object.keys(a).forEach(function (k) { out[k] = a[k]; });
    Object.keys(b).forEach(function (k) {
      if (!out[k] || ts(b[k].updated) > ts(out[k].updated)) out[k] = b[k];
    });
    return out;
  }

  function mergeDocs(a, b) {
    a = obj(a); b = obj(b);
    var dead = {}, out = { v: DOC_V, deleted: dead, profiles: {} };
    var ca = obj(a.cats), cb = obj(b.cats);
    if (a.cats || b.cats) out.cats = ts(cb.at) > ts(ca.at) ? b.cats : (a.cats || b.cats);
    [obj(a.deleted), obj(b.deleted)].forEach(function (d) {
      Object.keys(d).forEach(function (id) { dead[id] = Math.max(ts(dead[id]), ts(d[id])); });
    });
    var pa = obj(a.profiles), pb = obj(b.profiles);
    var ids = Object.keys(pa).concat(Object.keys(pb).filter(function (id) { return !pa[id]; }));
    ids.forEach(function (id) {
      if (dead[id]) return;
      var x = pa[id], y = pb[id];
      if (!x || !y) { out.profiles[id] = x || y; return; }
      var mx = obj(x.meta), my = obj(y.meta);
      var fx = ts(x.favsAt), fy = ts(y.favsAt);
      out.profiles[id] = {
        meta: ts(my.updated || my.created) > ts(mx.updated || mx.created) ? my : mx,
        watch: mergeWatch(obj(x.watch), obj(y.watch)),
        favs: null,
        favKeys: Object.assign({}, obj(x.favKeys), obj(y.favKeys)), // œuvre de chaque favori (lien entre playlists)
        favsAt: Math.max(fx, fy)
      };
      // Favoris : union des deux listes (jamais écrasés) ; un favori retiré est mémorisé (favsDel) et reste retiré
      // tant qu'une liste ne le contient pas avec une date plus récente que le retrait
      var dx = obj(x.favsDel), dy = obj(y.favsDel), del = {}, favs = [], seen = {};
      Object.keys(dx).concat(Object.keys(dy)).forEach(function (k) { del[k] = Math.max(ts(dx[k]), ts(dy[k])); });
      var first = fy > fx ? (y.favs || []) : (x.favs || []), second = fy > fx ? (x.favs || []) : (y.favs || []);
      first.concat(second).forEach(function (f) {
        if (seen[f]) return;
        seen[f] = true;
        var addedAt = Math.max((x.favs || []).indexOf(f) >= 0 ? fx : 0, (y.favs || []).indexOf(f) >= 0 ? fy : 0);
        if (del[f] && del[f] >= addedAt) return;
        favs.push(f);
      });
      out.profiles[id].favs = favs;
      out.profiles[id].favsDel = del;
    });
    return out;
  }

  /* ---------- catégories (masquées, ordre, choix Enfant) : communes à tous les profils et aux deux TV ----------
   * Les ids de catégories commencent par l'id local de la playlist (« sid:… »), différent d'une TV à l'autre :
   * dans le document, la playlist est remplacée par une empreinte de son serveur (type + hôte, jamais d'identifiants).
   */
  function hash(s) { var h = 5381; for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); }
  function hostOf(u) { var m = /^[a-z]+:\/\/(?:[^@\/]*@)?([^\/?#:]+)(?::(\d+))?/i.exec(String(u || '')); return m ? (m[1] + (m[2] ? ':' + m[2] : '')).toLowerCase() : ''; }
  function sourceMaps() {
    var toFp = {}, toSid = {};
    (store.get('sources', []) || []).forEach(function (s) {
      var host = hostOf(s.server || s.url);
      if (!host) return;
      var fp = 'f' + hash((s.type || 'm3u') + '|' + host);
      toFp[s.id] = fp;
      if (!toSid[fp]) toSid[fp] = s.id;
    });
    return { toFp: toFp, toSid: toSid };
  }
  function mapId(id, table) {
    var i = String(id).indexOf(':');
    if (i < 0) return null;
    var t = table[id.slice(0, i)];
    return t ? t + id.slice(i) : null;
  }
  function mapList(list, table) { return (list || []).map(function (id) { return mapId(id, table); }).filter(Boolean); }
  function mapKinds(o, table) { var out = {}; Object.keys(obj(o)).forEach(function (k) { out[k] = mapList(o[k], table); }); return out; }
  function catsOf(settings, table) {
    var s = obj(settings);
    return { hidden: mapKinds(s.hiddenCats, table), order: mapKinds(s.catOrder, table), kid: Array.isArray(s.kidCats) ? mapList(s.kidCats, table) : null };
  }
  // Réglages de catégories de cette TV, datés : la date change quand ils sont modifiés
  function localCats() {
    var c = catsOf(store.get('settings', {}), sourceMaps().toFp), h = hash(JSON.stringify(c));
    var prev = store.get('sync.catsHash', '');
    if (prev !== h) {
      // Première synchro de ces réglages : pas encore de date. La TV qui en a masqué le plus l'emporte (la mieux réglée),
      // toute modification ultérieure (date réelle) passe devant
      var n = 0;
      Object.keys(c.hidden).forEach(function (k) { n += c.hidden[k].length; });
      store.set('sync.catsHash', h);
      store.set('sync.catsAt', prev ? Date.now() : n);
    }
    c.at = ts(store.get('sync.catsAt', 0));
    return c;
  }
  function applyCats(c) {
    if (!c || ts(c.at) <= ts(store.get('sync.catsAt', 0))) return false;
    var s = obj(store.get('settings', {})), toSid = sourceMaps().toSid;
    s.hiddenCats = mapKinds(c.hidden, toSid);
    s.catOrder = mapKinds(c.order, toSid);
    s.kidCats = Array.isArray(c.kid) ? mapList(c.kid, toSid) : null;
    store.set('settings', s);
    store.set('sync.catsHash', hash(JSON.stringify(catsOf(s, sourceMaps().toFp))));
    store.set('sync.catsAt', ts(c.at));
    return true;
  }

  // ---------- données locales <-> document ----------
  function pkey(id, name) { return 'p.' + id + '.' + name; }

  function localDoc() {
    var doc = { v: DOC_V, deleted: obj(store.get('sync.deleted', {})), profiles: {}, cats: localCats() };
    (store.get('profiles', []) || []).forEach(function (p) {
      var meta = {};
      META_KEYS.forEach(function (k) { if (p[k] !== undefined) meta[k] = p[k]; });
      doc.profiles[p.id] = {
        meta: meta,
        watch: obj(store.get(pkey(p.id, 'watch'), {})),
        favs: store.get(pkey(p.id, 'favs'), []) || [],
        favKeys: obj(store.get(pkey(p.id, 'favKeys'), {})),
        favsDel: obj(store.get(pkey(p.id, 'favsDel'), {})),
        favsAt: ts(store.get(pkey(p.id, 'favsAt'), 0))
      };
    });
    return doc;
  }

  // Écrit chez soi ce qui diffère ; renvoie true si quelque chose a changé
  function applyDoc(doc) {
    var changed = { profiles: false, watch: false, favs: false, cats: applyCats(doc.cats) };
    var dead = obj(doc.deleted), prof = obj(doc.profiles);
    var localDead = obj(store.get('sync.deleted', {}));
    if (JSON.stringify(localDead) !== JSON.stringify(dead)) store.set('sync.deleted', dead);

    var list = (store.get('profiles', []) || []).filter(function (p) {
      if (!dead[p.id]) return true;
      store.keys().forEach(function (k) { if (k.indexOf('p.' + p.id + '.') === 0) store.del(k); });
      changed.profiles = true;
      return false;
    });
    Object.keys(prof).forEach(function (id) {
      var r = prof[id], m = obj(r.meta), cur = null, i;
      for (i = 0; i < list.length; i++) if (list[i].id === id) cur = list[i];
      if (!cur) {
        cur = { id: id, pin: null, likes: [] };
        list.push(cur);
        changed.profiles = true;
      }
      if (ts(m.updated || m.created) > ts(cur.updated || cur.created) || !cur.name) {
        META_KEYS.forEach(function (k) { if (m[k] !== undefined) cur[k] = m[k]; });
        changed.profiles = true;
      }
      var w = obj(r.watch);
      if (JSON.stringify(w) !== JSON.stringify(obj(store.get(pkey(id, 'watch'), {})))) {
        store.set(pkey(id, 'watch'), w); changed.watch = true;
      }
      // Le document est déjà la fusion des deux côtés : on l'adopte dès qu'il diffère (liste ou retraits)
      var rf = r.favs || [], rd = obj(r.favsDel);
      if (JSON.stringify(rf) !== JSON.stringify(store.get(pkey(id, 'favs'), []) || [])
        || JSON.stringify(rd) !== JSON.stringify(obj(store.get(pkey(id, 'favsDel'), {})))) {
        store.set(pkey(id, 'favs'), rf);
        store.set(pkey(id, 'favsDel'), rd);
        store.set(pkey(id, 'favsAt'), Math.max(ts(r.favsAt), ts(store.get(pkey(id, 'favsAt'), 0))));
        changed.favs = true;
      }
      var fk = obj(r.favKeys);
      if (JSON.stringify(fk) !== JSON.stringify(obj(store.get(pkey(id, 'favKeys'), {})))) store.set(pkey(id, 'favKeys'), fk);
    });
    if (changed.profiles) store.set('profiles', list);
    return changed;
  }

  // ---------- transport ----------
  // Une TV Android est le relais, sauf si elle est réglée « se connecte à une autre TV » (deux Google TV ensemble)
  function isHub() { return !!(window.AndroidApp && AndroidApp.syncGet) && store.get('sync.client', false) !== true; }
  function hubIp() { return store.get('sync.hub', ''); }
  // Code de couplage du relais (version publique : le relais refuse /sync sans lui) ; saisi une fois sur l'autre TV
  function hubKey() { return encodeURIComponent(String(store.get('sync.key', '') || '')); }

  function http(method, url, body, timeout) {
    return new Promise(function (resolve, reject) {
      var x = new XMLHttpRequest();
      x.open(method, url, true);
      x.timeout = timeout || 15000;
      if (body !== undefined) x.setRequestHeader('Content-Type', 'text/plain;charset=UTF-8');
      x.onload = function () { resolve({ status: x.status, text: x.responseText }); };
      x.onerror = function () { reject(new Error('réseau')); };
      x.ontimeout = function () { reject(new Error('délai')); };
      x.send(body);
    });
  }

  /* ---------- recherche automatique du relais ----------
   * Le Chromecast s'éteint et peut changer d'adresse : on balaie le réseau local (GET / → « MonIPTV »),
   * en commençant près de la dernière adresse connue. Sous-réseaux : celui de la TV, du dernier relais, puis les courants.
   */
  function ownIp() {
    try { if (window.webapis && webapis.network && webapis.network.getIp) return String(webapis.network.getIp() || ''); } catch (e) { /* pas d'API */ }
    try { if (window.AndroidApp && AndroidApp.ip) return String(AndroidApp.ip() || ''); } catch (e2) { /* pas d'API */ }
    return '';
  }
  function subnetOf(ip) { var m = /^(\d{1,3}\.\d{1,3}\.\d{1,3})\.\d{1,3}$/.exec(String(ip || '')); return m ? m[1] : ''; }

  // Adresses à essayer, dans l'ordre (pure, testée)
  function candidates(subnets, last, self) {
    var out = [], seen = {}, lastHost = Number(String(last || '').split('.')[3]) || 0;
    subnets.forEach(function (sn) {
      if (!sn || seen[sn]) return;
      seen[sn] = true;
      var hosts = [];
      for (var h = 1; h < 255; h++) hosts.push(h);
      if (sn === subnetOf(last)) hosts.sort(function (a, b) { return Math.abs(a - lastHost) - Math.abs(b - lastHost); });
      hosts.forEach(function (h) { var ip = sn + '.' + h; if (ip !== self) out.push(ip); });
    });
    return out;
  }

  function probe(ip) {
    return http('GET', 'http://' + ip + ':' + PORT + '/', undefined, 1500).then(function (r) {
      return r.status === 200 && /^MonIPTV/.test(r.text);
    }, function () { return false; });
  }

  var finding = null;
  function discover() {
    if (finding) return finding;
    var last = hubIp(), self = ownIp();
    var list = candidates([subnetOf(self), subnetOf(last), '192.168.86', '192.168.1', '192.168.0', '192.168.68'], last, self);
    var found = '', i = 0, WIDTH = 32;
    function worker() {
      if (found || i >= list.length) return Promise.resolve();
      var ip = list[i++];
      return probe(ip).then(function (ok) { if (ok && !found) found = ip; return worker(); });
    }
    var ws = [];
    for (var k = 0; k < WIDTH; k++) ws.push(worker());
    finding = Promise.all(ws).then(function () {
      finding = null;
      if (found) store.set('sync.hub', found);
      return found;
    });
    return finding;
  }

  // { rev, doc } du relais
  function hubGet() {
    // Document illisible (fichier abîmé par une coupure) : erreur de synchro, jamais un plantage au démarrage
    if (isHub()) return new Promise(function (resolve) { resolve(JSON.parse(AndroidApp.syncGet())); });
    if (!hubIp()) return Promise.reject(new Error('relais introuvable'));
    return http('GET', 'http://' + hubIp() + ':' + PORT + '/sync?k=' + hubKey()).then(function (r) {
      if (r.status === 401) throw new Error('code de couplage incorrect');
      if (r.status !== 200) throw new Error('HTTP ' + r.status);
      return JSON.parse(r.text);
    });
  }
  // true si écrit, false si la révision a changé entre-temps (conflit : recommencer)
  function hubPut(rev, doc) {
    var s = JSON.stringify(doc);
    if (isHub()) return Promise.resolve(AndroidApp.syncPut(rev, s) >= 0);
    return http('POST', 'http://' + hubIp() + ':' + PORT + '/sync?rev=' + rev + '&k=' + hubKey(), s).then(function (r) {
      if (r.status === 409) return false;
      if (r.status === 401) throw new Error('code de couplage incorrect');
      if (r.status !== 200) throw new Error('HTTP ' + r.status);
      return true;
    });
  }

  var sync = { PORT: PORT, mergeDocs: mergeDocs, localDoc: localDoc, applyDoc: applyDoc, isHub: isHub, candidates: candidates, discover: discover };
  var running = null, lastOk = 0, lastErr = '', lastFind = 0;
  var FIND_EVERY = 10 * 60000; // relais éteint : nouvelle recherche au plus toutes les 10 min

  sync.setKey = function (k) { store.set('sync.key', String(k || '').toUpperCase().replace(/[^A-Z2-9]/g, '')); };
  sync.key = function () { return String(store.get('sync.key', '') || ''); };
  sync.enabled = function () { return store.get('sync.on', false) === true; };
  sync.status = function () { return { ok: lastOk, err: lastErr }; };

  // force : recherche du relais même si la dernière est récente (bouton « Synchroniser maintenant »)
  sync.now = function (force) {
    if (!sync.enabled()) return Promise.resolve(false);
    if (running) return running;
    var tries = 0, searched = false;
    // Relais injoignable (éteint, nouvelle adresse) : on le cherche sur le réseau puis on réessaie une fois
    function attempt() {
      return once().catch(function (e) {
        if (isHub() || searched || /^HTTP/.test(e && e.message) || /couplage/.test(e && e.message)) throw e;
        if (!force && Date.now() - lastFind < FIND_EVERY) throw e;
        searched = true; lastFind = Date.now();
        return discover().then(function (ip) {
          if (!ip) throw new Error('relais introuvable');
          return once();
        });
      });
    }
    function once() {
      return hubGet().then(function (h) {
        var merged = mergeDocs(h && h.doc, localDoc());
        var ch = applyDoc(merged);
        return hubPut(h ? h.rev : 0, merged).then(function (ok) {
          if (!ok && ++tries < 3) return once();
          if (ch.profiles) bus.emit('profiles:changed');
          if (ch.watch) bus.emit('watch:changed', null);
          if (ch.favs) bus.emit('favs:changed', null);
          if (ch.cats) bus.emit('catalog:updated', { fresh: false });
          return ok;
        });
      });
    }
    running = attempt().then(function (ok) {
      running = null; lastOk = Date.now(); lastErr = '';
      bus.emit('sync:done', lastOk);
      return ok;
    }, function (e) {
      running = null; lastErr = (e && e.message) || String(e);
      bus.emit('sync:done', 0);
      return false;
    });
    return running;
  };

  // Après un changement local : synchronise quelques secondes plus tard (regroupe les écritures du lecteur)
  var timer = null;
  function soon() {
    if (!sync.enabled()) return;
    clearTimeout(timer);
    timer = setTimeout(sync.now, 4000);
  }
  var started = false;
  sync.start = function () {
    if (started) return;
    started = true;
    ['watch:changed', 'favs:changed'].forEach(function (ev) { bus.on(ev, function () { if (!running) soon(); }); });
    setInterval(function () { sync.now(); }, 60000);
    sync.now();
  };

  IPTV.sync = sync;
})(window.IPTV);


/* ---- core/license.js ---- */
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


/* ---- seasonal/christmas.js ---- */
(function (IPTV) {
  'use strict';
  /*
   * Mode Noël (module saisonnier isolé : seasonal/christmas.js + .css).
   * Pour le retirer : enlever ces deux fichiers du manifest.json et l'appel IPTV.xmas.init() de app.js.
   * Actif du 1er au 31 décembre (heure locale) en « Auto » ; « Toujours » / « Désactivé » par profil.
   * Animations (par profil) : full = tout ; reduced = fondus seulement ; off = éléments fixes.
   * Seuls transform et opacity sont animés ; la neige tient dans un seul canvas.
   */
  var XMAS = {};
  var MODES = ['auto', 'on', 'off'], LEVELS = ['full', 'reduced', 'off'];

  /* ---------- logique pure (testée) ---------- */
  XMAS.isActive = function (date, mode) {
    if (mode === 'on') return true;
    if (mode === 'off') return false;
    return date.getMonth() === 11;
  };
  // Jours restants avant le 25 décembre (0 les 24-25 et après : voir message)
  XMAS.daysLeft = function (date) {
    var y = date.getFullYear(), now = Date.UTC(y, date.getMonth(), date.getDate());
    var xmas = Date.UTC(y, 11, 25);
    if (now > Date.UTC(y, 11, 31)) xmas = Date.UTC(y + 1, 11, 25);
    return Math.round((xmas - now) / 86400000);
  };
  XMAS.countdown = function (date) {
    var m = date.getMonth(), d = date.getDate();
    if (m === 11 && (d === 24 || d === 25)) return { key: 'xmas.merry' };
    if (m === 11 && d >= 26) return { key: 'xmas.holidays' };
    var n = XMAS.daysLeft(date);
    return { key: n === 1 ? 'xmas.countOne' : 'xmas.count', n: n };
  };

  /* ---------- réglages par profil ---------- */
  function profileValue(name, def) {
    var P = IPTV.profiles, id = P.currentId() || IPTV.store.get('lastProfile', null);
    return id ? IPTV.store.get('p.' + id + '.' + name, def) : def;
  }
  XMAS.mode = function () { var v = profileValue('xmas', 'auto'); return MODES.indexOf(v) < 0 ? 'auto' : v; };
  XMAS.anim = function () { var v = profileValue('anim', 'full'); return LEVELS.indexOf(v) < 0 ? 'full' : v; };
  XMAS.setMode = function (v) { IPTV.profiles.setData('xmas', v); XMAS.refresh(); };
  XMAS.setAnim = function (v) { IPTV.profiles.setData('anim', v); XMAS.refresh(); };
  XMAS.active = function () { return XMAS.isActive(new Date(), XMAS.mode()); };

  /* ---------- ressources vectorielles ---------- */
  var uid = 0; // identifiants de dégradés uniques (plusieurs copies d'un même dessin dans la page)
  function lg(id, a, b, c) {
    return '<linearGradient id="' + id + '" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="' + a + '"/><stop offset=".55" stop-color="' + b +
      '"/><stop offset="1" stop-color="' + c + '"/></linearGradient>';
  }
  // Boules de fourrure : [x, y, rayon]
  function fur(list) {
    return list.map(function (c) { return '<circle cx="' + c[0] + '" cy="' + (c[1] + 2.5) + '" r="' + c[2] + '" fill="#c9d6ee"/>'; }).join('') +
      list.map(function (c) { return '<circle cx="' + c[0] + '" cy="' + c[1] + '" r="' + (c[2] - 0.6) + '" fill="#fff"/>'; }).join('');
  }
  function hatSvg() {
    var id = 'xh' + (++uid), band = [], i;
    for (i = 0; i < 10; i++) band.push([16 + i * 9.8, 78 + (i % 2 ? 1.5 : -1) - Math.sin(i / 9 * Math.PI) * 3, 10]);
    return '<svg viewBox="0 0 120 96" xmlns="http://www.w3.org/2000/svg"><defs>' + lg(id, '#ff5560', '#d41f2c', '#8e0f1c') + '</defs>' +
      '<path d="M15 76C17 44 36 14 62 7c24-6 41 8 47 38-9-11-21-15-29-10 11 11 18 25 20 41z" fill="url(#' + id + ')"/>' +
      '<path d="M80 35c11 11 18 25 20 41l-16 1c2-17-2-31-4-42z" fill="#7d0b17" opacity=".55"/>' +
      '<path d="M27 66C31 45 45 25 64 17" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round" opacity=".35"/>' +
      '<path d="M54 68c1-14 8-27 20-34" stroke="#7d0b17" stroke-width="2.5" fill="none" stroke-linecap="round" opacity=".5"/>' +
      fur(band) + '</svg>';
  }
  var POM = '<svg viewBox="0 0 40 40" xmlns="http://www.w3.org/2000/svg">' +
    fur([[20, 20, 13], [11, 15, 7], [29, 15, 7], [11, 26, 7], [29, 26, 7], [20, 9, 7], [20, 30, 7]]) + '<circle cx="15" cy="14" r="4" fill="#fff"/></svg>';
  function crystal(color, w) {
    var arm = '<path d="M0 0V-10M0-6l-3-3M0-6l3-3M0-3l-2-2M0-3l2-2" />', g = '';
    for (var a = 0; a < 360; a += 60) g += '<g transform="rotate(' + a + ')">' + arm + '</g>';
    return '<svg viewBox="-12 -12 24 24" xmlns="http://www.w3.org/2000/svg"><g fill="none" stroke="' + color + '" stroke-width="' + w + '" stroke-linecap="round">' + g + '</g></svg>';
  }
  var FLAKE = crystal('#eaf7ff', 1.8);
  var BELL = '<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path d="M12 3.5c-4 0-5.6 3-5.8 7-.1 3-.8 4.600-2.700 6.500h17c-1.900-1.900-2.600-3.500-2.700-6.500-.2-4-1.8-7-5.800-7z" fill="#ffd45c" stroke="#a8740a"/>' +
    '<path d="M9 7c-1 1.5-1.300 4-1.5 7" stroke="#fff6cf" stroke-width="1.6" fill="none" stroke-linecap="round"/><circle cx="12" cy="19.5" r="2.300" fill="#a8740a"/><path d="M12 3.500l-4-2v4zM12 3.500l4-2v4z" fill="#c8102e"/></svg>';
  var HOLLY = '<svg viewBox="0 0 64 48" xmlns="http://www.w3.org/2000/svg"><path d="M30 26C22 12 12 8 2 10c4 4 3 8 1 11 5-1 8 2 8 7 4-3 8-2 10 2 2-3 5-4 9-4z" fill="#1f8a46" stroke="#0e5a2b"/>' +
    '<path d="M34 26C42 12 52 8 62 10c-4 4-3 8-1 11-5-1-8 2-8 7-4-3-8-2-10 2-2-3-5-4-9-4z" fill="#27a356" stroke="#0e5a2b"/>' +
    '<g fill="#e3202f" stroke="#8e0f1c"><circle cx="27" cy="29" r="6"/><circle cx="38" cy="29" r="6"/><circle cx="32" cy="20" r="6"/></g><g fill="#ffd6d9"><circle cx="25" cy="27" r="1.600"/><circle cx="36" cy="27" r="1.600"/><circle cx="30" cy="18" r="1.600"/></g></svg>';
  var SPARK = '<svg viewBox="-12 -12 24 24" xmlns="http://www.w3.org/2000/svg"><path d="M0-12C1.5-3 3-1.500 12 0 3 1.500 1.500 3 0 12-1.500 3-3 1.500-12 0-3-1.500-1.500-3 0-12z" fill="#ffe9a3"/></svg>';
  function starSvg() {
    var id = 'xs' + (++uid);
    return '<svg viewBox="0 0 320 60" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="' + id + '" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="280" y2="0">' +
      '<stop offset="0" stop-color="#ffd76a" stop-opacity="0"/><stop offset="1" stop-color="#fff3c4"/></linearGradient></defs>' +
      '<path d="M0 30L282 22v16z" fill="url(#' + id + ')"/><path d="M60 17L270 27M90 45L270 34" stroke="url(#' + id + ')" stroke-width="2" fill="none"/>' +
      '<circle cx="288" cy="30" r="28" fill="#ffd76a" opacity=".18"/><circle cx="288" cy="30" r="17" fill="#ffd76a" opacity=".3"/>' +
      '<path d="M288 6c2.500 17 7 21.500 24 24-17 2.500-21.500 7-24 24-2.500-17-7-21.500-24-24 17-2.500 21.500-7 24-24z" fill="#fffbe6"/></svg>';
  }
  // Renne au galop (les pattes pivotent) ; nose = nez rouge pour le renne de tête
  function reindeer(x, nose) {
    function leg(cls, px) { return '<g class="xmas-leg ' + cls + '" style="transform-origin:' + px + 'px 52px"><path d="M' + px + ' 52l-3 14 3 14" stroke="#6e4325" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M' + (px - 1) + ' 80h5" stroke="#2c1a0d" stroke-width="4" stroke-linecap="round"/></g>'; }
    return '<g transform="translate(' + x + ',0)">' + leg('l2', 30) + leg('l1', 70) +
      '<ellipse cx="50" cy="48" rx="29" ry="15" fill="#9a6337"/><ellipse cx="50" cy="55" rx="20" ry="6" fill="#c79262" opacity=".7"/>' +
      '<path d="M66 44l14-22 11 5-9 27z" fill="#9a6337"/><ellipse cx="91" cy="23" rx="13" ry="8.5" fill="#a96f3f" transform="rotate(14 91 23)"/>' +
      '<path d="M84 17l-9-6 5 11z" fill="#7d4d29"/><circle cx="91" cy="20" r="1.800" fill="#1b120a"/><circle cx="103" cy="27" r="' + (nose ? 4.5 : 3) + '" fill="' + (nose ? '#ff2f3d' : '#3a2414') + '"/>' +
      '<path d="M86 14c-5-7-3-12 1-14M84 7l-8-3M91 14c0-8 5-11 9-12M95 6l8 1" stroke="#d8b98a" stroke-width="3" fill="none" stroke-linecap="round"/>' +
      '<path d="M66 40c4 8 10 12 16 13" stroke="#c8102e" stroke-width="4" fill="none"/><circle cx="76" cy="51" r="3.500" fill="#ffd45c"/>' +
      '<path d="M21 42l-9-7 7 13z" fill="#e9d3ae"/>' + leg('l1', 38) + leg('l2', 62) + '</g>';
  }
  var DEER = '<svg viewBox="0 0 360 92" xmlns="http://www.w3.org/2000/svg">' +
    '<path d="M104 52Q160 66 190 46T288 46" stroke="#c8102e" stroke-width="2.5" fill="none"/>' +
    '<rect x="26" y="26" width="22" height="22" rx="2" fill="#27a356"/><path d="M37 26v22M26 36h22" stroke="#ffd45c" stroke-width="3"/>' +
    '<rect x="50" y="18" width="26" height="30" rx="2" fill="#2f6fd0"/><path d="M63 18v30M50 31h26" stroke="#fff" stroke-width="3"/><circle cx="84" cy="34" r="13" fill="#8a5a2b"/>' +
    '<path d="M10 34c8 2 10 14 22 14h66c6 0 10-8 12-18 8 12 3 34-14 38H34C16 68 8 54 10 34z" fill="#c8102e"/><path d="M18 52c12 8 66 8 90 0" stroke="#ffd45c" stroke-width="4" fill="none"/>' +
    '<path d="M36 68v10M86 68v10M16 78h88c12 0 16-8 11-13" stroke="#ffd45c" stroke-width="4" fill="none" stroke-linecap="round"/>' +
    reindeer(138, false) + reindeer(240, true) + '</svg>';
  // Congère statique en bas d'écran
  var DRIFT = '<svg viewBox="0 0 1920 40" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">' +
    '<path d="M0 40V18C120 4 210 30 340 27s190-17 320-8 210 20 350 12 220-24 370-14 190 22 300 12 170-26 240-20v31z" fill="#eaf4ff" opacity=".2"/>' +
    '<path d="M0 40V30c150-12 260 12 420 4s270-10 420 0 300 8 460-4 260 2 380 4 180-12 240-10v16z" fill="#fff" opacity=".32"/></svg>';

  function svgEl(cls, svg) { var e = document.createElement('span'); e.className = cls; e.innerHTML = svg; return e; }
  function makeHat() {
    var h = svgEl('xmas-hat', hatSvg());
    h.appendChild(svgEl('xmas-pom', POM));
    return h;
  }

  /* ---------- état ---------- */
  var root = null, active = false, level = 'full', timers = {}, observer = null, queued = false;
  function isKid() { var p = IPTV.profiles.current(); return !!(p && p.type === 'kid'); }
  function full() { return active && level === 'full'; }
  function playing() { return document.body.classList.contains('playing'); } // posé par le lecteur
  function t(k, v) { return IPTV.i18n.t(k, v); }

  /* ---------- neige : un canvas, un requestAnimationFrame ---------- */
  var snow = { canvas: null, ctx: null, flakes: [], sprite: null, raf: 0, last: 0, frames: 0, since: 0, limit: 0 };
  function baseCount() { return window.AndroidApp ? 20 : 40; } // Chromecast : moitié moins que la TV
  function wanted() { var n = Math.round(baseCount() * (isKid() ? 1.4 : 1)); return snow.limit ? Math.min(n, snow.limit) : n; }
  function sprite() {
    var c = document.createElement('canvas'); c.width = c.height = 24;
    var x = c.getContext('2d'), g = x.createRadialGradient(12, 12, 1, 12, 12, 11);
    g.addColorStop(0, 'rgba(255,255,255,.95)'); g.addColorStop(0.45, 'rgba(235,245,255,.65)'); g.addColorStop(1, 'rgba(235,245,255,0)');
    x.fillStyle = g; x.beginPath(); x.arc(12, 12, 11, 0, 6.3); x.fill();
    return c;
  }
  function crystalSprite() {
    var c = document.createElement('canvas'); c.width = c.height = 48;
    var x = c.getContext('2d');
    x.translate(24, 24); x.strokeStyle = '#f2f9ff'; x.lineWidth = 2.4; x.lineCap = 'round';
    for (var i = 0; i < 6; i++) {
      x.rotate(Math.PI / 3); x.beginPath();
      x.moveTo(0, 0); x.lineTo(0, -21); x.moveTo(0, -12); x.lineTo(-6, -18); x.moveTo(0, -12); x.lineTo(6, -18); x.moveTo(0, -6); x.lineTo(-4, -10); x.moveTo(0, -6); x.lineTo(4, -10);
      x.stroke();
    }
    return c;
  }
  // 3 plans : lointain (petit, pâle, lent), moyen, et quelques cristaux proches qui tournent
  var LAYERS = [{ s: 6, ds: 4, v: 20, a: 0.45 }, { s: 11, ds: 7, v: 38, a: 0.85 }, { s: 20, ds: 12, v: 55, a: 0.8 }];
  function flake(anywhere) {
    var r = Math.random(), z = r < 0.5 ? 0 : r < 0.84 ? 1 : 2, L = LAYERS[z];
    return { z: z, x: Math.random() * 1920, y: anywhere ? Math.random() * 1080 : -40, s: L.s + Math.random() * L.ds, v: L.v + Math.random() * 20,
      a: Math.random() * 6.28, w: 0.5 + Math.random() * 0.8, d: 10 + z * 12 + Math.random() * 14, r: Math.random() * 6.28, rv: (Math.random() - 0.5) * 0.9 };
  }
  function snowFrame(ts) {
    snow.raf = requestAnimationFrame(snowFrame);
    if (!snow.canvas.parentNode) root.appendChild(snow.canvas); // l'écran a été reconstruit
    var dt = snow.last ? Math.min(0.05, (ts - snow.last) / 1000) : 0.016;
    snow.last = ts;
    // Cadence mesurée : sous 45 images/s sur 3 s, moitié moins de flocons (jamais sous 8)
    snow.frames++;
    if (!snow.since) snow.since = ts;
    if (ts - snow.since > 3000) {
      if (snow.frames / ((ts - snow.since) / 1000) < 45 && snow.flakes.length > 8) snow.limit = Math.max(8, Math.floor(snow.flakes.length / 2));
      snow.frames = 0; snow.since = ts;
    }
    var n = wanted();
    while (snow.flakes.length < n) snow.flakes.push(flake(true));
    if (snow.flakes.length > n) snow.flakes.length = n;
    var ctx = snow.ctx;
    ctx.clearRect(0, 0, 1920, 1080);
    for (var i = 0; i < snow.flakes.length; i++) {
      var f = snow.flakes[i];
      f.y += f.v * dt; f.a += f.w * dt;
      if (f.y > 1090) { snow.flakes[i] = f = flake(false); }
      var px = f.x + Math.sin(f.a) * f.d;
      ctx.globalAlpha = LAYERS[f.z].a;
      if (f.z < 2) ctx.drawImage(snow.sprite, px, f.y, f.s, f.s);
      else {
        f.r += f.rv * dt;
        ctx.save(); ctx.translate(px, f.y); ctx.rotate(f.r); ctx.drawImage(snow.crystal, -f.s / 2, -f.s / 2, f.s, f.s); ctx.restore();
      }
    }
  }
  function snowStart() {
    if (snow.raf || !root) return;
    if (!snow.canvas) {
      snow.canvas = document.createElement('canvas');
      snow.canvas.className = 'xmas-snow'; snow.canvas.width = 1920; snow.canvas.height = 1080;
      snow.ctx = snow.canvas.getContext('2d');
      if (!snow.ctx) return;
      snow.sprite = sprite();
      snow.crystal = crystalSprite();
    }
    if (!snow.canvas.parentNode) root.appendChild(snow.canvas);
    snow.last = 0; snow.since = 0; snow.frames = 0;
    snow.raf = requestAnimationFrame(snowFrame);
  }
  function snowStop() {
    if (snow.raf) cancelAnimationFrame(snow.raf);
    snow.raf = 0;
    if (snow.canvas && snow.canvas.parentNode) snow.canvas.parentNode.removeChild(snow.canvas);
  }

  /* ---------- renne (profils enfants) ---------- */
  function deerLater() {
    clearTimeout(timers.deer);
    timers.deer = setTimeout(function () {
      if (full() && isKid() && !playing() && !document.hidden && root) {
        var d = svgEl('xmas-deer', DEER);
        root.appendChild(d);
        setTimeout(function () { if (d.parentNode) d.parentNode.removeChild(d); }, 12500);
      }
      deerLater();
    }, 45000 + Math.random() * 15000);
  }

  /* ---------- guirlande + bonnet qui suivent le focus ---------- */
  var garland = null, bonnet = null, cache = {};
  var BULBS = ['#ff4b55', '#ffcf3f', '#3fdc6e', '#4aa8ff'];
  // Points régulièrement répartis sur le pourtour (rectangle w × h), avec la direction vers l'intérieur
  function garlandSvg(w, h) {
    var m = 7, sides = [[m, m, w - m, m, 0, 1], [w - m, m, w - m, h - m, -1, 0], [w - m, h - m, m, h - m, 0, -1], [m, h - m, m, m, 1, 0]];
    var wire = 'M' + m + ' ' + m, bulbs = ['', '', '', ''], k = 0;
    sides.forEach(function (d) {
      var len = Math.abs(d[2] - d[0]) + Math.abs(d[3] - d[1]), n = Math.max(1, Math.round(len / 40));
      for (var i = 0; i < n; i++) {
        var x0 = d[0] + (d[2] - d[0]) * i / n, y0 = d[1] + (d[3] - d[1]) * i / n, x1 = d[0] + (d[2] - d[0]) * (i + 1) / n, y1 = d[1] + (d[3] - d[1]) * (i + 1) / n;
        wire += 'Q' + ((x0 + x1) / 2 + d[4] * 9) + ' ' + ((y0 + y1) / 2 + d[5] * 9) + ' ' + x1 + ' ' + y1;
        var cx = (x0 + x1) / 2 + d[4] * 4.5, cy = (y0 + y1) / 2 + d[5] * 4.5, c = k++ % 4, col = BULBS[c];
        var ang = Math.round(Math.atan2(d[5], d[4]) * 180 / Math.PI - 90 + (i % 2 ? 14 : -14));
        bulbs[c] += '<g transform="translate(' + cx.toFixed(1) + ' ' + cy.toFixed(1) + ') rotate(' + ang + ')"><circle cy="8" r="14" fill="' + col + '" opacity=".22"/>' +
          '<circle cy="8" r="9" fill="' + col + '" opacity=".35"/><rect x="-3.5" y="-1" width="7" height="6" rx="1.5" fill="#2b4a36"/>' +
          '<path d="M0 3c6 1 7 7 4.500 11C3 17 1 18 0 20c-1-2-3-3-4.500-6C-7 10-6 4 0 3z" fill="' + col + '"/>' +
          '<ellipse cx="-2" cy="9" rx="1.600" ry="3" fill="#fff" opacity=".8"/></g>';
      }
    });
    function layer(cls, inner) { return '<svg class="' + cls + '" viewBox="0 0 ' + w + ' ' + h + '" width="' + w + '" height="' + h + '">' + inner + '</svg>'; }
    // Les ampoules éteintes restent visibles (corps sombre) sous les calques qui clignotent
    var off = bulbs.join('').replace(/<circle[^>]*>/g, '').replace(/<ellipse[^>]*>/g, '');
    return layer('xg-wire', '<path d="' + wire + '" fill="none" stroke="#1d5b36" stroke-width="3"/><g opacity=".55">' + off + '</g>') +
      bulbs.map(function (b, i) { return layer('xg xg' + i, b); }).join('');
  }
  function drawGarland() {
    var w = garland.offsetWidth, h = garland.offsetHeight;
    if (!w || !h) return;
    var key = w + 'x' + h;
    if (garland.getAttribute('data-size') === key) return;
    garland.innerHTML = cache[key] || (cache[key] = garlandSvg(w, h));
    garland.setAttribute('data-size', key);
  }
  function onFocus(elm) {
    if (!garland) return;
    if (garland.parentNode) garland.parentNode.removeChild(garland);
    if (bonnet.parentNode) bonnet.parentNode.removeChild(bonnet);
    if (!active || !elm || !elm.classList) return;
    if (!(elm.classList.contains('poster') || elm.classList.contains('prof-tile') || elm.classList.contains('ep'))) return;
    (elm.querySelector('.poster-img') || elm.querySelector('.prof-avatar') || elm).appendChild(garland);
    elm.appendChild(bonnet);
    drawGarland();
    // relance le « pop » (lecture forcée d'une propriété pour redémarrer l'animation)
    bonnet.classList.remove('pop');
    if (level === 'full') { void bonnet.offsetWidth; bonnet.classList.add('pop'); }
  }

  /* ---------- décor : chapeaux, accueil, flocons, clochettes, étoile ---------- */
  function each(sel, fn) { Array.prototype.forEach.call(root.querySelectorAll(sel), fn); }
  function greetText(box) {
    var p = IPTV.profiles.current(), c = XMAS.countdown(new Date());
    var title = t('xmas.hello', { name: p ? p.name : '' });
    var sub = t(c.key, { n: c.n });
    var h = box.querySelector('.xmas-title-text'), s = box.querySelector('.xmas-count');
    if (h.textContent !== title) h.textContent = title;
    if (s.textContent !== sub) s.textContent = sub;
  }
  function decorate() {
    queued = false;
    if (!root || !active) return;
    each('.intro-logo, .menu-logo', function (n) { if (!n.querySelector('.xmas-hat')) n.appendChild(makeHat()); });
    // Logo de l'écran des profils : une image seule, le chapeau est posé à côté, aux mêmes coordonnées
    each('.prof-logo', function (n) {
      if (n.nextSibling && n.nextSibling.classList && n.nextSibling.classList.contains('xmas-hat')) return;
      var h = makeHat(); h.classList.add('on-prof');
      n.parentNode.insertBefore(h, n.nextSibling);
    });
    each('.home', function (home) {
      var box = home.querySelector('.xmas-greet');
      if (!box) {
        box = document.createElement('div'); box.className = 'xmas-greet';
        box.innerHTML = '<span class="xmas-holly">' + HOLLY + '</span><div class="xmas-title"><span class="xmas-title-text"></span><span class="xmas-shine"></span></div>' +
          '<div class="xmas-count"></div><span class="xmas-twinkle t1">' + SPARK + '</span><span class="xmas-twinkle t2">' + SPARK + '</span><span class="xmas-twinkle t3">' + SPARK + '</span>';
        home.appendChild(box);
      }
      greetText(box);
    });
    each('.badge-done, .badge-corner', function (b) {
      if (b.nextSibling && b.nextSibling.classList && b.nextSibling.classList.contains('xmas-flake')) return;
      var f = svgEl('xmas-flake ' + (b.classList.contains('badge-done') ? 'at-done' : 'at-corner'), FLAKE);
      b.parentNode.insertBefore(f, b.nextSibling);
    });
    // Mêmes badges dans la liste des épisodes
    each('.ep-check, .ep-corner', function (b) {
      if (b.nextSibling && b.nextSibling.classList && b.nextSibling.classList.contains('xmas-flake')) return;
      b.parentNode.insertBefore(svgEl('xmas-flake in-ep', FLAKE), b.nextSibling);
    });
    if (!root.querySelector('.xmas-drift')) root.appendChild(svgEl('xmas-drift', DRIFT));
    each('.badge-ribbon.season', function (r) { if (!r.querySelector('.xmas-bell')) r.appendChild(svgEl('xmas-bell', BELL)); });
    each('.intro', function (i) {
      if (level !== 'full' || i.querySelector('.xmas-star')) return;
      i.appendChild(svgEl('xmas-star', starSvg()));
      for (var k = 1; k <= 6; k++) i.appendChild(svgEl('xmas-dust d' + k, SPARK));
    });
  }
  // Regroupe les changements (défilement rapide des rangées) : au plus un passage toutes les 120 ms
  function later() { if (!queued) { queued = true; setTimeout(decorate, 120); } }

  function undecorate() {
    each('.xmas-drift, .xmas-dust, .xmas-hat, .xmas-greet, .xmas-flake, .xmas-bell, .xmas-star, .xmas-deer, .xmas-garland, .xmas-bonnet', function (n) { n.parentNode.removeChild(n); });
  }

  /* ---------- application de l'état ---------- */
  XMAS.refresh = function () {
    if (!root) return;
    var was = active;
    active = XMAS.active();
    level = XMAS.anim();
    var body = document.body;
    body.classList.toggle('xmas', active);
    body.classList.toggle('anim-reduced', level === 'reduced');
    body.classList.toggle('anim-off', level === 'off');
    if (full() && !playing() && !document.hidden) snowStart(); else snowStop();
    if (!active) { if (was) undecorate(); return; }
    decorate();
    if (IPTV.nav.current) onFocus(IPTV.nav.current());
  };

  XMAS.init = function () {
    if (observer || !IPTV.ui || !IPTV.ui.root) return;
    root = IPTV.ui.root;
    garland = document.createElement('span'); garland.className = 'xmas-garland';
    bonnet = makeHat(); bonnet.className = 'xmas-bonnet';
    observer = new MutationObserver(function () { if (active) later(); });
    observer.observe(root, { childList: true, subtree: true });
    IPTV.bus.on('nav:focus', onFocus);
    IPTV.bus.on('profile:selected', function () { snow.limit = 0; XMAS.refresh(); });
    // Lecture vidéo : neige arrêtée dès que le lecteur pose la classe « playing », relancée ensuite
    var wasPlaying = false;
    new MutationObserver(function () {
      if (playing() === wasPlaying) return;
      wasPlaying = playing();
      if (wasPlaying) snowStop(); else XMAS.refresh();
    }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
    document.addEventListener('visibilitychange', function () { XMAS.refresh(); });
    // Passage de minuit (1er décembre / 1er janvier) sans redémarrage, et texte du compte à rebours
    timers.day = setInterval(function () { if (XMAS.active() !== active) XMAS.refresh(); else if (active) later(); }, 20000);
    deerLater();
    XMAS.refresh();
  };

  IPTV.xmas = XMAS;
})(window.IPTV);


/* ---- ui/nav.js ---- */
(function (IPTV) {
  'use strict';

  var KEYS = {
    LEFT: 37, UP: 38, RIGHT: 39, DOWN: 40, ENTER: 13, BACK: 10009, ESC: 27, BACKSPACE: 8,
    RED: 403, GREEN: 404, YELLOW: 405, BLUE: 406, CH_UP: 427, CH_DOWN: 428,
    PLAY: 415, PAUSE: 19, PLAYPAUSE: 10252, STOP: 413, FF: 417, RW: 412, INFO: 457, PRECH: 10190,
    N0: 48, N1: 49, N2: 50, N3: 51, N4: 52, N5: 53, N6: 54, N7: 55, N8: 56, N9: 57
  };

  var TIZEN_KEYS = ['PreviousChannel', 'ColorF0Red', 'ColorF1Green', 'ColorF2Yellow', 'ColorF3Blue', 'ChannelUp', 'ChannelDown',
    '0', '1', '2', '3', '4', '5', '6', '7', '8', '9',
    'MediaPlay', 'MediaPause', 'MediaPlayPause', 'MediaStop', 'MediaFastForward', 'MediaRewind', 'Info'];

  var DIRS = {};
  DIRS[KEYS.LEFT] = 'left'; DIRS[KEYS.UP] = 'up'; DIRS[KEYS.RIGHT] = 'right'; DIRS[KEYS.DOWN] = 'down';

  var MARGIN = 80;          // marge de visibilité au défilement (px)
  var LONG_MS = 800;        // appui long OK

  var nav = { KEYS: KEYS, longPress: { ms: LONG_MS } };
  var stack = [];
  var current = null;
  var enterState = null;
  var installed = false;

  // ---------- utilitaires ----------
  function isText(t) {
    if (!t || !t.tagName) return false;
    if (t.tagName === 'TEXTAREA') return true;
    if (t.tagName !== 'INPUT') return false;
    var ty = (t.type || 'text').toLowerCase();
    return ty !== 'button' && ty !== 'checkbox' && ty !== 'radio' && ty !== 'submit';
  }

  function visible(el) {
    if (!el || !el.isConnected) return false;
    if (el.getClientRects().length === 0) return false;
    var cs = window.getComputedStyle(el);
    return cs.visibility !== 'hidden';
  }

  function focusables(root) {
    var list = root.querySelectorAll('[data-focus]');
    var out = [];
    for (var i = 0; i < list.length; i++) if (visible(list[i])) out.push(list[i]);
    return out;
  }

  function normCode(e) {
    var c = e.keyCode;
    if (c >= 96 && c <= 105) return c - 48;            // pavé numérique PC
    if (c >= 112 && c <= 115) return KEYS.RED + (c - 112); // F1-F4
    if (c === 33) return KEYS.CH_UP;
    if (c === 34) return KEYS.CH_DOWN;
    if (c === 27 || c === 8) return KEYS.BACK;
    if (c === 73) return KEYS.INFO;                    // i
    return c;
  }

  // ---------- pile de couches ----------
  nav.top = function () { return stack.length ? stack[stack.length - 1] : null; };
  nav.current = function () { return current; };
  nav.depth = function () { return stack.length; };

  nav.push = function (layer) {
    layer._prev = current;
    stack.push(layer);
    if (layer.focusFirst) nav.focusFirst(layer.root);
    return layer;
  };

  nav.remove = function (layer, noRestore) {
    var idx = stack.indexOf(layer);
    if (idx < 0) return;
    var wasTop = idx === stack.length - 1;
    stack.splice(idx, 1);
    if (!wasTop || noRestore) return;
    var top = nav.top();
    var prev = layer._prev;
    if (prev && prev.isConnected && visible(prev) && (!top || top.root.contains(prev))) nav.focus(prev);
    else if (top) nav.focusFirst(top.root);
  };

  nav.pop = function (noRestore) {
    var l = nav.top();
    if (l) nav.remove(l, noRestore);
    return l;
  };

  // ---------- focus ----------
  nav.focusFirst = function (root) {
    root = root || (nav.top() && nav.top().root) || document.body;
    var list = focusables(root), i, pick = null;
    for (i = 0; i < list.length; i++) if (list[i].hasAttribute('data-autofocus')) { pick = list[i]; break; }
    if (!pick) pick = list[0];
    if (pick) nav.focus(pick);
    return pick;
  };

  function scrollAxis(box, el, horiz) {
    var b = box.getBoundingClientRect();
    var target = el;
    if (!horiz) {
      var row = el.closest('[data-row]');
      if (row && box.contains(row)) {
        var rr = row.getBoundingClientRect();
        if (rr.height <= b.height - 2 * MARGIN) target = row; // garde le titre de rangée visible
      }
    }
    var r = target.getBoundingClientRect();
    var lo = horiz ? b.left : b.top, hi = horiz ? b.right : b.bottom;
    var s = horiz ? r.left : r.top, e = horiz ? r.right : r.bottom;
    var delta = 0;
    if (e > hi - MARGIN) delta = e - (hi - MARGIN);
    if (s - delta < lo + MARGIN) delta = s - (lo + MARGIN);
    if (!delta) return;
    if (horiz) box.scrollLeft += delta; else box.scrollTop += delta;
  }

  function ensureVisible(el) {
    var sx = el.closest('[data-scroll-x]');
    if (sx) scrollAxis(sx, el, true);
    var sy = el.closest('[data-scroll-y]');
    if (sy) scrollAxis(sy, el, false);
  }
  nav.scrollIntoView = ensureVisible;

  nav.focus = function (el) {
    if (!el) return;
    if (current && current !== el) current.classList.remove('focused');
    current = el;
    el.classList.add('focused');
    var row = el.closest('[data-row]');
    if (row) row._navLast = el;
    var top = nav.top();
    if (top && top.root && top.root.contains(el) && !el.closest('[data-nav-column]')) top._lastContent = el;
    if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
      try { el.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
    } else if (document.activeElement && isText(document.activeElement)) {
      document.activeElement.blur();
    }
    ensureVisible(el);
    IPTV.bus.emit('nav:focus', el);
  };

  // ---------- déplacement spatial ----------
  function score(dir, c, r) {
    var cx = (c.left + c.right) / 2, cy = (c.top + c.bottom) / 2;
    var rx = (r.left + r.right) / 2, ry = (r.top + r.bottom) / 2;
    var main, perp, centerPerp;
    if (dir === 'right') {
      if (rx <= cx + 1) return Infinity;
      main = Math.max(0, r.left - c.right);
      perp = Math.max(0, r.top - c.bottom, c.top - r.bottom); centerPerp = Math.abs(ry - cy);
    } else if (dir === 'left') {
      if (rx >= cx - 1) return Infinity;
      main = Math.max(0, c.left - r.right);
      perp = Math.max(0, r.top - c.bottom, c.top - r.bottom); centerPerp = Math.abs(ry - cy);
    } else if (dir === 'down') {
      if (ry <= cy + 1) return Infinity;
      main = Math.max(0, r.top - c.bottom);
      perp = Math.max(0, r.left - c.right, c.left - r.right); centerPerp = Math.abs(rx - cx);
    } else {
      if (ry >= cy - 1) return Infinity;
      main = Math.max(0, c.top - r.bottom);
      perp = Math.max(0, r.left - c.right, c.left - r.right); centerPerp = Math.abs(rx - cx);
    }
    return main + 2 * perp + 0.05 * centerPerp;
  }

  // Le style calculé (visibility) coûte cher sur TV : on ne le lit que pour les éléments retenus, pas pour tout l'écran
  function shown(el) { return window.getComputedStyle(el).visibility !== 'hidden'; }

  function move(dir) {
    var layer = nav.top();
    var root = layer ? layer.root : document.body;
    if (!current || !root.contains(current) || !visible(current)) { nav.focusFirst(root); return; }
    // Colonne de navigation (ex. menu latéral) : haut/bas restent dans la colonne
    var col = current.closest('[data-nav-column]');
    if (col) {
      if (dir === 'up' || dir === 'down') {
        var inCol = focusables(col);
        inCol.sort(function (a, b) { return a.getBoundingClientRect().top - b.getBoundingClientRect().top; });
        var ci = inCol.indexOf(current), nx = inCol[ci + (dir === 'down' ? 1 : -1)];
        if (nx) nav.focus(nx); // en butée : rien
        return;
      }
      var lc = layer && layer._lastContent;
      if (dir === 'right' && lc && lc !== current && root.contains(lc) && !col.contains(lc) && visible(lc)) {
        nav.focus(lc);
        return;
      }
    }
    // Rangée horizontale : voisin direct dans la rangée, sans mesurer tout l'écran
    if (!col && (dir === 'left' || dir === 'right') && current.parentNode && current.parentNode.closest('[data-scroll-x]')) {
      var sib = current;
      do { sib = dir === 'right' ? sib.nextElementSibling : sib.previousElementSibling; } while (sib && !sib.hasAttribute('data-focus'));
      if (sib && visible(sib)) { nav.focus(sib); return; }
    }
    // Haut/bas entre rangées empilées : seule la rangée voisine est mesurée (l'accueil compte des centaines d'affiches)
    var scope = root, row = !col && (dir === 'up' || dir === 'down') ? current.closest('[data-row]') : null;
    if (row && root.contains(row)) {
      var nr = row;
      do { nr = dir === 'down' ? nr.nextElementSibling : nr.previousElementSibling; } while (nr && !nr.hasAttribute('data-row'));
      if (nr && nr.querySelector('[data-focus]') && nr.getClientRects().length) scope = nr;
    }
    var all = scope.querySelectorAll('[data-focus]');
    var c = current.getBoundingClientRect();
    var ranked = [], i, x, r, d;
    for (i = 0; i < all.length; i++) {
      x = all[i];
      if (x === current) continue;
      // Hors menu : on n'entre dans une colonne (menu latéral) que par Gauche
      if (!col && dir !== 'left' && x.closest('[data-nav-column]')) continue;
      r = x.getBoundingClientRect();
      if (!r.width && !r.height) continue; // non affiché
      d = score(dir, c, r);
      if (d < Infinity) ranked.push({ el: x, d: d });
    }
    ranked.sort(function (a, b) { return a.d - b.d; });
    var best = null;
    for (i = 0; i < ranked.length && !best; i++) if (shown(ranked[i].el)) best = ranked[i].el;
    if (!best) return;
    if (dir === 'up' || dir === 'down') {
      var br = best.closest('[data-row]'), cr = current.closest('[data-row]');
      if (br && br !== cr && br._navLast && br._navLast !== best && br._navLast.isConnected && root.contains(br._navLast) && visible(br._navLast)) best = br._navLast;
    }
    nav.focus(best);
  }
  nav.move = move;

  /* ---------- diagnostic de fluidité (Paramètres → Mise à jour) ----------
   * Pour chaque flèche : attente (touche en file car la TV était occupée), calcul (déplacement + focus),
   * total jusqu'à l'image affichée (deux requestAnimationFrame). Médiane et maximum des 30 derniers appuis.
   */
  var perf = { on: false, list: [], box: null };
  function med(a) { var s = a.slice().sort(function (x, y) { return x - y; }); return s.length ? s[s.length >> 1] : 0; }
  function perfShow() {
    if (!perf.box) {
      perf.box = document.createElement('div');
      perf.box.style.cssText = 'position:fixed;right:24px;bottom:24px;z-index:9999;padding:12px 18px;border-radius:12px;' +
        'background:rgba(0,0,0,.85);color:#fff;font:24px/1.35 monospace;white-space:pre;pointer-events:none';
      document.body.appendChild(perf.box);
    }
    var L = perf.list, last = L[L.length - 1];
    function col(k) { return L.map(function (x) { return x[k]; }); }
    perf.box.textContent = !last ? 'Diagnostic : appuyez sur les flèches' :
      'Dernier : ' + last.tot + ' ms (attente ' + last.wait + ', calcul ' + last.js + ')\n' +
      'Médiane : ' + med(col('tot')) + ' ms · max ' + Math.max.apply(null, col('tot')) + ' ms\n' +
      'Calcul médian : ' + med(col('js')) + ' ms · attente médiane : ' + med(col('wait')) + ' ms\n' +
      'Appuis : ' + L.length + ' · éléments : ' + document.querySelectorAll('[data-focus]').length;
  }
  function timedMove(dir, e) {
    var t0 = performance.now();
    var ts = e && e.timeStamp > 0 && e.timeStamp <= t0 ? e.timeStamp : t0;
    move(dir);
    var t1 = performance.now();
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        perf.list.push({ wait: Math.round(t0 - ts), js: Math.round(t1 - t0), tot: Math.round(performance.now() - ts) });
        if (perf.list.length > 30) perf.list.shift();
        perfShow();
      });
    });
  }
  nav.perf = function (on) {
    if (on === undefined) return perf.on;
    perf.on = !!on; perf.list = [];
    if (perf.on) perfShow();
    else if (perf.box) { perf.box.parentNode.removeChild(perf.box); perf.box = null; }
    return perf.on;
  };

  // ---------- touches ----------
  function openKeyboard(inp) {
    if (!IPTV.ui || !IPTV.ui.keyboard) return;
    IPTV.ui.keyboard(inp.value || '', { title: inp.getAttribute('placeholder') || '', secret: inp.type === 'password' })
      .then(function (v) {
        if (v === null || v === undefined) return;
        inp.value = v;
        inp.dispatchEvent(new Event('input', { bubbles: true }));
        inp.dispatchEvent(new Event('change', { bubbles: true }));
      });
  }

  function activate(el) {
    if (isText(el)) openKeyboard(el); else el.click();
  }

  function ensureFocus() {
    var layer = nav.top();
    var root = layer ? layer.root : document.body;
    if (!current || !visible(current) || !root.contains(current)) nav.focusFirst(root);
    return current;
  }

  function doBack(layer) {
    if (layer && layer.onBack && layer.onBack() === true) return;
    if (IPTV.ui && IPTV.ui.back) IPTV.ui.back();
  }

  function clearEnter() {
    if (enterState && enterState.timer) clearTimeout(enterState.timer);
    enterState = null;
  }

  function fireLong(st) {
    st.fired = true;
    st.el.dispatchEvent(new CustomEvent('longok', { bubbles: true }));
  }

  function onEnterDown(e, layer) {
    e.preventDefault();
    if (layer && layer.onKey && layer.onKey(KEYS.ENTER, e) === true) { clearEnter(); return; }
    var now = Date.now();
    if (enterState && !e.repeat && now - enterState.last > 800) clearEnter(); // keyup perdu
    if (!enterState) {
      var st = { el: ensureFocus(), t: now, last: now, fired: false, timer: null };
      // La télécommande Samsung n'envoie souvent pas de keydown répété : minuterie dédiée
      st.timer = setTimeout(function () {
        st.timer = null;
        if (enterState === st && !st.fired && st.el && st.el.isConnected) fireLong(st);
      }, LONG_MS);
      enterState = st;
      return;
    }
    enterState.last = now;
    if (!enterState.fired && now - enterState.t >= LONG_MS && enterState.el) fireLong(enterState);
  }

  function onKeyDown(e) {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    var k = e.key;
    if (isText(e.target) && ((k && k.length === 1) || e.keyCode === 8 || e.keyCode === 46)) return; // saisie native
    var code = normCode(e);
    var layer = nav.top();
    if (code === KEYS.ENTER) { onEnterDown(e, layer); return; }
    if (layer && layer.onKey && layer.onKey(code, e) === true) { e.preventDefault(); return; }
    if (DIRS[code]) { e.preventDefault(); if (perf.on) timedMove(DIRS[code], e); else move(DIRS[code]); return; }
    if (code === KEYS.BACK) { e.preventDefault(); doBack(layer); }
  }

  function onKeyUp(e) {
    if (e.keyCode !== KEYS.ENTER) return;
    var top = nav.top();
    if (top && top.onKeyUp && top.onKeyUp(KEYS.ENTER, e) === true) { clearEnter(); e.preventDefault(); return; }
    var s = enterState;
    clearEnter();
    if (!s) return;
    e.preventDefault();
    if (s.fired) return;
    if (!s.el || !s.el.isConnected) return;
    if (Date.now() - s.t >= LONG_MS) fireLong(s); // sécurité : minuterie en retard
    else activate(s.el);
  }

  nav.register = function () {
    var tz = window.tizen;
    if (tz && tz.tvinputdevice) {
      TIZEN_KEYS.forEach(function (n) {
        try { tz.tvinputdevice.registerKey(n); } catch (e) { /* touche non supportée */ }
      });
    }
    if (!installed) {
      installed = true;
      document.addEventListener('keydown', onKeyDown);
      document.addEventListener('keyup', onKeyUp);
    }
  };

  IPTV.nav = nav;
})(window.IPTV);


/* ---- ui/components.js ---- */
(function (IPTV) {
  'use strict';

  var el = IPTV.util.el;
  var nav = IPTV.nav;
  function t(k, v) { return IPTV.i18n ? IPTV.i18n.t(k, v) : k; }

  var ui = IPTV.ui = IPTV.ui || {};
  ui.screens = ui.screens || {};
  ui.root = ui.root || null;

  function host() { return ui.root || document.body; }
  function log(e) { if (window.console) console.error('[ui]', e); }

  ui.init = function (rootEl) {
    ui.root = rootEl;
    rootEl.classList.add('ui-root');
    ui.applyTheme();
  };

  ui.applyTheme = function () {
    var p = IPTV.profiles && IPTV.profiles.current ? IPTV.profiles.current() : null;
    document.body.classList.toggle('kid', !!(p && p.type === 'kid'));
  };

  // =====================================================================
  // Écrans : pile d'historique
  // =====================================================================
  var stack = [];
  var MAX_HISTORY = 20;

  function focusIndex(entry, f) {
    var list = entry.el.querySelectorAll('[data-focus]');
    for (var i = 0; i < list.length; i++) if (list[i] === f) return i;
    return -1;
  }

  function saveFocus(entry) {
    var f = nav.current();
    if (!f || !entry.el || !entry.el.contains(f)) return null;
    return { el: f, id: f._item ? f._item.id : null, idx: focusIndex(entry, f) };
  }

  function findById(root, id) {
    var list = root.querySelectorAll('[data-item-id]');
    for (var i = 0; i < list.length; i++) if (list[i]._item && list[i]._item.id === id) return list[i];
    return null;
  }

  // Positions de défilement : display:none les fait perdre
  function saveScroll(entry) {
    var out = [{ el: entry.el, l: entry.el.scrollLeft, t: entry.el.scrollTop }];
    var list = entry.el.querySelectorAll('[data-scroll-x],[data-scroll-y]');
    for (var i = 0; i < list.length; i++) out.push({ el: list[i], l: list[i].scrollLeft, t: list[i].scrollTop });
    return out;
  }

  function restoreScroll(entry) {
    var s = entry.scroll;
    if (!s) return;
    for (var i = 0; i < s.length; i++) {
      if (s[i].l) s[i].el.scrollLeft = s[i].l;
      if (s[i].t) s[i].el.scrollTop = s[i].t;
    }
  }

  function restoreFocus(entry) {
    var s = entry.saved, target = null, i, list;
    if (!s) return false;
    if (s.el && s.el.isConnected) target = s.el;
    if (!target && s.id) {
      target = findById(entry.el, s.id);
      if (!target) {
        // rendu par morceaux : étendre rangées / grille jusqu'à l'élément
        list = entry.el.querySelectorAll('[data-row]');
        for (i = 0; i < list.length && !target; i++) {
          if (list[i].ensureItem && list[i].ensureItem(s.id)) target = findById(list[i], s.id);
        }
        if (!target && entry.el._ensureItem && entry.el._ensureItem(s.id)) target = findById(entry.el, s.id);
      }
    }
    if (!target && s.idx >= 0) target = entry.el.querySelectorAll('[data-focus]')[s.idx] || null;
    if (target) { nav.focus(target); return true; }
    return false;
  }

  function hideEntry(entry) {
    if (!entry.layer) return;
    try { if (entry.scr.onHide) entry.scr.onHide(); } catch (e) { log(e); }
    entry.saved = saveFocus(entry);
    if (entry.el) entry.scroll = saveScroll(entry);
    nav.remove(entry.layer, true);
    entry.layer = null;
  }

  function detach(entry, keepEntryEl) {
    if (!entry.el) return;
    if (keepEntryEl) { entry.el.style.display = 'none'; return; }
    if (entry.el.parentNode) entry.el.parentNode.removeChild(entry.el);
    entry.el = null;
  }

  function mount(entry, restore) {
    var scr = entry.scr;
    var kept = !!entry.el;
    try {
      if (!entry.el) {
        entry.el = scr.render(entry.params);
        entry.el.classList.add('screen');
      }
    } catch (e) {
      log(e);
      ui.toast(t('error.generic'));
      return;
    }
    if (!entry.el.parentNode) host().appendChild(entry.el);
    entry.el.style.display = '';
    if (restore && kept) restoreScroll(entry);
    entry.layer = {
      root: entry.el,
      onKey: function (code, e) { return scr.onKey ? scr.onKey(code, e) === true : false; },
      onBack: function () {
        if (scr.onBack && scr.onBack() === true) return true;
        if (stack.length > 1) ui.back(); else IPTV.bus.emit('ui:exit');
        return true;
      }
    };
    nav.push(entry.layer);
    try { if (scr.onShow) scr.onShow(entry.el, entry.params, restore && kept); } catch (e2) { log(e2); }
    if (restore && kept) { try { ui.refreshBadges(entry.el); } catch (e3) { log(e3); } }
    var ok = restore ? restoreFocus(entry) : false;
    if (!ok) nav.focusFirst(entry.el);
  }

  ui.show = function (name, params, opts) {
    opts = opts || {};
    var scr = ui.screens[name];
    if (!scr) { log('écran inconnu: ' + name); return; }
    var cur = stack[stack.length - 1];
    if (cur) {
      hideEntry(cur);
      if (opts.replace) { detach(cur, false); stack.pop(); } else detach(cur, !!cur.scr.keepAlive);
    }
    while (stack.length >= MAX_HISTORY) { var old = stack.shift(); detach(old, false); }
    var entry = { name: name, params: params || {}, scr: scr, el: null, layer: null, saved: null };
    stack.push(entry);
    ui.colorHints(null);
    ui.applyTheme();
    mount(entry, false);
    return entry.el;
  };

  ui.back = function () {
    if (stack.length < 2) return false;
    var cur = stack.pop();
    hideEntry(cur);
    detach(cur, false);
    var prev = stack[stack.length - 1];
    ui.colorHints(null);
    ui.applyTheme();
    mount(prev, true);
    return true;
  };

  ui.reset = function (name, params) {
    while (stack.length) {
      var e = stack.pop();
      hideEntry(e);
      detach(e, false);
    }
    return ui.show(name, params);
  };

  ui.current = function () {
    var e = stack[stack.length - 1];
    return e ? { name: e.name, params: e.params, el: e.el, screen: e.scr } : null;
  };

  // =====================================================================
  // Toast
  // =====================================================================
  var toasts = null;
  ui.toast = function (text, ms) {
    ms = ms || 3500;
    if (!toasts || toasts.parentNode !== host()) {
      toasts = el('div.toasts');
      host().appendChild(toasts);
    }
    var n = el('div.toast', { text: text });
    toasts.appendChild(n);
    requestAnimationFrame(function () { requestAnimationFrame(function () { n.classList.add('in'); }); });
    setTimeout(function () {
      n.classList.remove('in');
      setTimeout(function () { if (n.parentNode) n.parentNode.removeChild(n); }, 300);
    }, ms);
    return n;
  };

  // =====================================================================
  // Modale générique
  // =====================================================================
  function openModal(content, o) {
    var overlay = el('div.overlay', {}, content);
    host().appendChild(overlay);
    var layer = { root: overlay, focusFirst: true, onKey: o.onKey, onBack: o.onBack };
    nav.push(layer);
    requestAnimationFrame(function () { overlay.classList.add('in'); });
    return {
      overlay: overlay,
      close: function () {
        nav.remove(layer);
        if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
      }
    };
  }

  function button(label, attrs, onclick) {
    var b = el('button.btn', Object.assign({ 'data-focus': '', type: 'button', text: label }, attrs || {}));
    b.addEventListener('click', onclick);
    return b;
  }

  // =====================================================================
  // Popup
  // =====================================================================
  ui.popup = function (o) {
    o = o || {};
    return new Promise(function (resolve) {
      var done = false, modal;
      function close(v) {
        if (done) return;
        done = true;
        modal.close();
        resolve(v === undefined ? null : v);
      }
      if (o.handle) o.handle.close = close; // fermeture par le code appelant (ex. réception d'un transfert)
      var box = el('div.popup');
      if (o.title) box.appendChild(el('h2.popup-title', { text: o.title }));
      if (o.body) {
        if (typeof o.body === 'string') box.appendChild(el('div.popup-body', { text: o.body }));
        else box.appendChild(el('div.popup-body', {}, o.body));
      }
      var firstItem = null, primary = null;
      if (o.list && o.list.length) {
        var list = el('div.popup-list', { 'data-scroll-y': '' });
        o.list.forEach(function (it, i) {
          var kids = [];
          if (it.image) kids.push(el('img.popup-item-img', { src: it.image, alt: '' }));
          kids.push(el('div.popup-item-text', {}, [
            el('div.popup-item-label', { text: it.label || '' }),
            it.sub ? el('div.popup-item-sub', { text: it.sub }) : null
          ]));
          var b = el('button.popup-item', { 'data-focus': '', type: 'button' }, kids);
          b.addEventListener('click', function () {
            var r = it.action ? it.action() : undefined;
            close(it.value !== undefined ? it.value : (r !== undefined ? r : i));
          });
          if (!firstItem) firstItem = b;
          list.appendChild(b);
        });
        box.appendChild(list);
      }
      if (o.buttons && o.buttons.length) {
        var bar = el('div.popup-buttons');
        o.buttons.forEach(function (bt) {
          var b = button(bt.label, { class: 'btn' + (bt.primary ? ' primary' : '') }, function () {
            if (bt.action) bt.action();
            close(bt.value !== undefined ? bt.value : bt.label);
          });
          if (bt.primary && !primary) primary = b;
          bar.appendChild(b);
        });
        box.appendChild(bar);
      }
      var af = primary || firstItem || box.querySelector('[data-focus]');
      if (af) af.setAttribute('data-autofocus', '');
      var dismissable = o.dismissable !== false;
      modal = openModal(box, {
        onKey: function (code, e) { return o.onKey ? o.onKey(code, e) === true : false; },
        onBack: function () { if (dismissable) close(null); return true; }
      });
      if (!af) { /* popup sans élément focusable : Retour la ferme */ }
    });
  };

  // =====================================================================
  // PIN
  // =====================================================================
  ui.pinPrompt = function (title, o) {
    o = o || {};
    var len = o.length || 4;
    return new Promise(function (resolve) {
      var digits = '', done = false, modal;
      var boxes = [];
      var boxRow = el('div.pin-boxes');
      for (var i = 0; i < len; i++) { var b = el('div.pin-box', {}, el('span.pin-dot')); boxes.push(b); boxRow.appendChild(b); }
      function paint() { boxes.forEach(function (x, k) { x.classList.toggle('filled', k < digits.length); }); }
      function close(v) { if (done && v === null) return; done = true; modal.close(); resolve(v); }
      function add(d) {
        if (done || digits.length >= len) return;
        digits += d; paint();
        if (digits.length < len) return;
        // o.check : mauvais code → on vide et on reste ouvert pour réessayer
        if (o.check && !o.check(digits)) {
          done = true;
          setTimeout(function () { digits = ''; done = false; paint(); titleEl.textContent = t('pin.wrong'); titleEl.classList.add('pin-error'); }, 160);
          return;
        }
        done = true; setTimeout(function () { modal.close(); resolve(digits); }, 160);
      }
      function del() { if (done) return; digits = digits.slice(0, -1); paint(); }

      var pad = el('div.pin-pad');
      ['1', '2', '3', '4', '5', '6', '7', '8', '9'].forEach(function (d) {
        pad.appendChild(button(d, { class: 'btn pin-key' + (d === '5' ? '' : '') , 'data-autofocus': d === '5' ? '' : null }, function () { add(d); }));
      });
      pad.appendChild(button(t('kb.delete'), { class: 'btn pin-key pin-small' }, del));
      pad.appendChild(button('0', { class: 'btn pin-key' }, function () { add('0'); }));
      pad.appendChild(button(t('btn.cancel'), { class: 'btn pin-key pin-small' }, function () { close(null); }));

      var titleEl = el('h2.popup-title', { text: title || t('pin.enter') });
      var box = el('div.popup.pin-popup', {}, [titleEl, boxRow, pad]);
      modal = openModal(box, {
        onKey: function (code, e) {
          if (code >= 48 && code <= 57) { add(String.fromCharCode(code)); return true; }
          if (e && e.keyCode === 8) { del(); return true; }
          return false;
        },
        onBack: function () { close(null); return true; }
      });
    });
  };

  ui.requireParent = function () {
    var pp = IPTV.profiles && IPTV.profiles.parentPin;
    if (!pp || !pp.isSet()) return Promise.resolve(true);
    return ui.pinPrompt(t('pin.parent'), { check: pp.check }).then(function (pin) {
      if (pin === null) return false;
      ui.parentAt = Date.now();
      return true;
    });
  };

  // =====================================================================
  // Clavier AZERTY
  // =====================================================================
  var KB_ROWS = [
    '1234567890'.split(''),
    'azertyuiop'.split(''),
    'qsdfghjklm'.split(''),
    ['w', 'x', 'c', 'v', 'b', 'n', '.', '-', '_', '@'],
    [':', '/', '?', '=', '&', '%', { txt: '.com', w: 2 }, { txt: 'https://', w: 2 }]
  ];

  ui.keyboard = function (initial, o) {
    o = o || {};
    return new Promise(function (resolve) {
      var text = String(initial || ''), caps = false, reveal = false, done = false, modal;
      var field = el('div.kb-field');
      var letterKeys = [];

      function paint() {
        var shown = o.secret && !reveal ? new Array(text.length + 1).join('•') : text;
        field.textContent = '';
        field.appendChild(document.createTextNode(shown));
        field.appendChild(el('span.kb-caret'));
        if (o.onChange) { try { o.onChange(text); } catch (e) { log(e); } }
      }
      function add(s) { text += s; paint(); }
      function del() { text = text.slice(0, -1); paint(); }
      function finish(v) { if (done) return; done = true; try { native.blur(); } catch (e) { /* rien */ } modal.close(); resolve(v); }

      var grid = el('div.kb-grid');
      KB_ROWS.forEach(function (row) {
        row.forEach(function (k) {
          var label = typeof k === 'string' ? k : k.txt;
          var span = typeof k === 'string' ? 1 : k.w;
          var b = button(label, { class: 'btn kb-key', style: span > 1 ? { gridColumn: 'span ' + span } : null }, function () {
            if (typeof k === 'string') add(caps && /[a-z]/.test(k) ? k.toUpperCase() : k); else add(k.txt);
          });
          if (typeof k === 'string' && /[a-z]/.test(k)) { b._base = k; letterKeys.push(b); }
          if (k === 'a') b.setAttribute('data-autofocus', '');
          grid.appendChild(b);
        });
      });
      var shiftBtn = button(t('kb.shift'), { class: 'btn kb-key kb-wide', style: { gridColumn: 'span 2' } }, function () {
        caps = !caps;
        shiftBtn.classList.toggle('on', caps);
        letterKeys.forEach(function (b) { b.textContent = caps ? b._base.toUpperCase() : b._base; });
      });
      grid.appendChild(shiftBtn);
      grid.appendChild(button(t('kb.space'), { class: 'btn kb-key kb-wide', style: { gridColumn: 'span 2' } }, function () { add(' '); }));
      grid.appendChild(button(t('kb.delete'), { class: 'btn kb-key kb-wide', style: { gridColumn: 'span 2' } }, del));
      grid.appendChild(button(t('btn.cancel'), { class: 'btn kb-key kb-wide', style: { gridColumn: 'span 2' } }, function () { finish(null); }));
      grid.appendChild(button(t('kb.ok'), { class: 'btn kb-key kb-wide primary', style: { gridColumn: 'span 2' } }, function () { finish(text); }));

      // Clavier du téléphone : vrai champ de saisie, piloté par le clavier système de la TV
      // (appli Google TV ou SmartThings sur le téléphone : taper ou coller)
      var native = el('input.kb-native', { type: o.secret ? 'password' : 'text', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false' });
      native.addEventListener('input', function () { text = native.value; paint(); });
      var phoneBtn = button(t('kb.phone'), { class: 'btn kb-phone' }, function () {
        native.value = text;
        native.type = o.secret && !reveal ? 'password' : 'text';
        head.classList.add('native');
        native.focus();
      });

      var head = el('div.kb-head', {}, [field, native, phoneBtn]);
      if (o.secret) {
        var eye = button(t('kb.show'), { class: 'btn kb-eye' }, function () {
          reveal = !reveal; eye.textContent = reveal ? t('kb.hide') : t('kb.show');
          native.type = reveal ? 'text' : 'password';
          paint();
        });
        head.appendChild(eye);
      }
      var box = el('div.kb', {}, [o.title ? el('h2.kb-title', { text: o.title }) : null, head,
        el('div.kb-phonehelp', { text: t('kb.phoneHelp') }), grid]);
      modal = openModal(box, {
        onKey: function (code, e) {
          // Champ natif : « Entrée » du clavier système (ou OK) valide la saisie
          if (e && e.target === native) {
            if (code === IPTV.nav.KEYS.ENTER) { native.blur(); finish(native.value); return true; }
            return false;
          }
          if (e) {
            if (e.keyCode === 8) { del(); return true; }
            if (e.key && e.key.length === 1) { add(e.key); return true; }
          }
          if (code >= 48 && code <= 57) { add(String.fromCharCode(code)); return true; }
          return false;
        },
        onBack: function () { finish(null); return true; }
      });
      paint();
    });
  };

  // =====================================================================
  // Barre d'aide couleurs
  // =====================================================================
  var hints = null;
  ui.colorHints = function (list) {
    if (!hints || hints.parentNode !== host()) {
      hints = el('div.hints');
      host().appendChild(hints);
    }
    hints.textContent = '';
    if (!list || !list.length) { hints.style.display = 'none'; return hints; }
    hints.style.display = '';
    list.forEach(function (h) {
      hints.appendChild(el('span.hint', {}, [el('i.dot.dot-' + h.color), el('span', { text: h.label })]));
    });
    return hints;
  };

  // =====================================================================
  // Vignettes + badges
  // =====================================================================
  var CHECK_SVG = '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  var HEART_SVG = '<svg viewBox="0 0 24 24" width="30" height="30"><path fill="#FF4081" d="M12 21s-8-5.2-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.8-8 11-8 11z"/></svg>';

  function hue(s) {
    var h = 0;
    s = String(s || '');
    for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 360;
    return h;
  }

  function fallbackCard(item) {
    var h = hue(item.name || item.title);
    return el('div.poster-fallback', {
      style: { background: 'linear-gradient(145deg,hsl(' + h + ',55%,38%),hsl(' + ((h + 40) % 360) + ',60%,22%))' }
    }, el('span', { text: item.name || item.title || '' }));
  }

  function applyBadges(card) {
    var item = card._item, o = card._opts || {};
    if (!item) return;
    var box = card.querySelector('.poster-img');
    if (!box) return;
    var old = box.querySelectorAll('.badge'), i;
    for (i = old.length - 1; i >= 0; i--) old[i].parentNode.removeChild(old[i]);

    var status = 'none', prog = null, w = null;
    if (item.kind === 'series') {
      var ss = o.seriesStatus;
      if (typeof ss === 'function') ss = ss(item);
      status = ss || 'none';
    } else if (item.kind !== 'live' && IPTV.watch && IPTV.watch.status) {
      status = IPTV.watch.status(item.id) || 'none';
    }
    if (status === 'progress') {
      prog = typeof o.progress === 'function' ? o.progress(item) : o.progress;
      if ((prog === undefined || prog === null) && item.kind !== 'series' && IPTV.watch && IPTV.watch.get) {
        w = IPTV.watch.get(item.id);
        if (w && w.dur > 0) prog = w.pos / w.dur;
      }
    }

    var rb = o.ribbon;
    if (rb === undefined && item.kind === 'series' && IPTV.newcontent && IPTV.newcontent.ribbon) rb = IPTV.newcontent.ribbon(item.id);
    card.classList.toggle('has-ribbon', !!rb);
    if (rb === 'season') box.appendChild(el('div.badge.badge-ribbon.season', { text: t('badge.newSeason') }));
    else if (rb === 'episode') box.appendChild(el('div.badge.badge-ribbon.episode', { text: t('badge.newEpisode') }));

    if (status === 'done') box.appendChild(el('div.badge.badge-done', { html: CHECK_SVG }));
    else if (status === 'progress') {
      box.appendChild(el('div.badge.badge-corner'));
      if (prog !== null && prog !== undefined && !isNaN(prog)) {
        var pct = Math.max(0, Math.min(1, prog)) * 100;
        box.appendChild(el('div.badge.badge-bar', {}, el('div.badge-fill', { style: { width: pct + '%' } })));
      }
    }

    if (IPTV.profiles && IPTV.profiles.isFav && IPTV.profiles.isFav(item.id)) {
      box.appendChild(el('div.badge.badge-fav', { html: HEART_SVG }));
    }
  }

  // Demande une affiche de secours ; remplace la carte `fb` si elle est encore dans le DOM.
  function requestArt(box, item, fb, badUrl) {
    IPTV.artwork.request(item, function (u) {
      if (u && fb.parentNode === box) setPosterImage(box, item, u, true, fb);
    }, badUrl || undefined);
  }

  // Affiche une image dans `box`. isRetry = l'URL vient d'artwork : en cas d'échec, simple carte de secours.
  // `old` = élément à remplacer (sinon ajout).
  function setPosterImage(box, item, url, isRetry, old) {
    var img = el('img', { src: url, alt: '', loading: 'lazy', decoding: 'async' });
    if (old) {
      img.style.opacity = '0';
      img.style.transition = 'opacity .3s';
      img.addEventListener('load', function () { img.style.opacity = '1'; });
    }
    img.addEventListener('error', function () {
      if (img.parentNode !== box) return;
      var fb = fallbackCard(item);
      box.replaceChild(fb, img);
      if (!isRetry && (item.kind === 'movie' || item.kind === 'series') && IPTV.artwork) requestArt(box, item, fb, url);
    });
    if (old && old.parentNode === box) box.replaceChild(img, old); else box.appendChild(img);
  }

  ui.poster = function (item, opts) {
    opts = opts || {};
    var size = opts.size || 'poster';
    var name = item.name || item.title || '';
    var card = el('div.poster.poster-' + size, { 'data-focus': '', 'data-item-id': item.id });
    var box = el('div.poster-img');
    var canArt = (item.kind === 'movie' || item.kind === 'series') && IPTV.artwork;
    if (item.logo) {
      setPosterImage(box, item, item.logo, false);
    } else {
      var cu = canArt ? IPTV.artwork.cached(item) : null;
      if (cu) setPosterImage(box, item, cu, true);
      else {
        var fb = fallbackCard(item);
        box.appendChild(fb);
        if (canArt) requestArt(box, item, fb, null);
      }
    }
    card.appendChild(box);
    if (opts.rank) { card.classList.add('ranked'); card.appendChild(el('div.poster-rank', { text: String(opts.rank) })); }
    card.appendChild(el('div.poster-title', { text: name }));
    card._item = item;
    card._opts = opts;
    applyBadges(card);
    return card;
  };

  ui.refreshBadges = function (root) {
    var list = (root || ui.root || document).querySelectorAll('[data-item-id]');
    for (var i = 0; i < list.length; i++) applyBadges(list[i]);
  };

  // =====================================================================
  // Rangée horizontale
  // =====================================================================
  var CHUNK = 30;

  ui.row = function (title, items, opts) {
    opts = opts || {};
    items = items || [];
    var rendered = 0;
    var track = el('div.row-track');
    var scroller = el('div.row-scroll', { 'data-scroll-x': '' }, track);
    var row = el('section.row', { 'data-row': '' }, [title ? el('h2.row-title', { text: title }) : null, scroller]);
    row._items = items;

    function more() {
      var end = Math.min(items.length, rendered + CHUNK);
      for (; rendered < end; rendered++) {
        var it = items[rendered];
        var po = {};
        var k;
        for (k in opts) if (Object.prototype.hasOwnProperty.call(opts, k)) po[k] = opts[k];
        if (opts.itemOpts) { var extra = opts.itemOpts(it) || {}; for (k in extra) po[k] = extra[k]; }
        track.appendChild(ui.poster(it, po));
      }
    }
    more();

    track.addEventListener('click', function (e) {
      var c = e.target.closest ? e.target.closest('[data-item-id]') : null;
      if (c && opts.onSelect) opts.onSelect(c._item, c);
    });
    track.addEventListener('longok', function (e) {
      var c = e.target.closest ? e.target.closest('[data-item-id]') : null;
      if (c && opts.onLongOk) opts.onLongOk(c._item, c);
    });

    var seen = false;
    function onFocus(f) {
      if (!row.isConnected) { if (seen) IPTV.bus.off('nav:focus', onFocus); return; }
      seen = true;
      if (rendered >= items.length || !track.contains(f)) return;
      var idx = Array.prototype.indexOf.call(track.children, f);
      if (idx >= rendered - 6) more();
    }
    IPTV.bus.on('nav:focus', onFocus);

    row.ensureItem = function (id) {
      var idx = -1, i;
      for (i = 0; i < items.length; i++) if (items[i].id === id) { idx = i; break; }
      if (idx < 0) return false;
      while (rendered <= idx && rendered < items.length) more();
      return true;
    };

    row.update = function (newItems) {
      items = newItems || [];
      row._items = items;
      track.textContent = '';
      rendered = 0;
      more();
    };
    return row;
  };

  // =====================================================================
  // Menu latéral
  // =====================================================================
  var ICONS = {
    home: '<path d="M3 11l9-8 9 8v10a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
    live: '<rect x="2" y="6" width="20" height="14" rx="2"/><path d="M8 2l4 4 4-4"/>',
    movies: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M7 3v18M17 3v18M3 8h4M3 12h4M3 16h4M17 8h4M17 12h4M17 16h4"/>',
    series: '<rect x="3" y="8" width="18" height="13" rx="2"/><path d="M7 4h10M5 6h14"/>',
    guide: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 9h18M8 2v4M16 2v4M7 13h4M7 17h8"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-5-5"/>',
    favs: '<path d="M12 21s-8-5.2-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.8-8 11-8 11z"/>',
    settings: '<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>',
    playlist: '<path d="M3 6h13M3 12h13M3 18h8"/><path d="M17 15l4 3-4 3z"/>',
    profiles: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/>'
  };
  function icon(name) {
    return '<svg viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + (ICONS[name] || '') + '</svg>';
  }

  var MENU_ITEMS = [
    { id: 'home', key: 'menu.home', icon: 'home', screen: 'home' },
    { id: 'live', key: 'menu.live', icon: 'live', screen: 'live' },
    { id: 'movies', key: 'menu.movies', icon: 'movies', screen: 'movies' },
    { id: 'series', key: 'menu.series', icon: 'series', screen: 'series' },
    { id: 'guide', key: 'menu.guide', icon: 'guide', screen: 'guide' },
    { id: 'search', key: 'menu.search', icon: 'search', screen: 'search' },
    { id: 'favs', key: 'menu.favs', icon: 'favs', screen: 'favs' },
    { id: 'playlist', key: 'menu.playlist', icon: 'playlist', action: function () { ui.chooseSource(); } },
    { id: 'settings', key: 'menu.settings', icon: 'settings', screen: 'settings' },
    { id: 'profiles', key: 'menu.profiles', icon: 'profiles', screen: 'profiles' }
  ];

  function avatarSvg(id) {
    if (!IPTV.avatars || !IPTV.avatars.list) return '';
    var l = IPTV.avatars.list();
    for (var i = 0; i < l.length; i++) if (l[i].id === id) return l[i].svg;
    return l.length ? l[0].svg : '';
  }

  /* ---------- Playlists : une seule affichée, bascule entre les playlists enregistrées ---------- */
  ui.switchSource = function (id) {
    var C = IPTV.catalog, prev = C.activeId();
    if (!id || id === prev) return Promise.resolve(false);
    // Liens entre playlists (favoris, suivi) créés avec la playlist encore affichée, avant de la quitter
    try { IPTV.profiles.backfillFavKeys(); IPTV.watch.backfillKeys(); } catch (e) { console.warn('[playlist] liens', e); }
    C.setActive(id);
    var ld = ui.loading(t('source.loading'));
    return C.load({ force: true }).then(function () {
      ld.close();
      try { IPTV.epg.load({ force: true }); } catch (e) { /* EPG facultatif */ }
      ui.toast(t('source.switched', { name: (C.active() || {}).name || '' }), 4000);
      return true;
    }, function (e) {
      // Playlist injoignable : on revient à la précédente (toujours affichée)
      ld.close();
      C.setActive(prev);
      ui.toast(t('source.error', { msg: (e && e.message) || String(e) }), 7000);
      return false;
    });
  };

  ui.chooseSource = function () {
    // Profil Enfant : changer de playlist donne accès à tout son contenu → code parent
    var prof = IPTV.profiles.current();
    if (prof && prof.type === 'kid' && !ui._sourceOk) {
      return ui.requireParent().then(function (ok) {
        if (!ok) return;
        ui._sourceOk = true;
        try { return ui.chooseSource(); } finally { ui._sourceOk = false; }
      });
    }
    var C = IPTV.catalog, cur = C.activeId();
    var list = C.sources().map(function (s) {
      return { label: (s.id === cur ? '✓ ' : '') + s.name, sub: t(s.type === 'xtream' ? 'source.xtream' : 'source.m3u'), value: s.id };
    });
    return ui.popup({ title: t('source.choose'), list: list }).then(function (id) {
      if (id && id !== cur) return ui.switchSource(id).then(function (ok) { if (ok) ui.show('home', null, { replace: true }); });
    });
  };

  ui.menu = function (items, active) {
    var prof = IPTV.profiles && IPTV.profiles.current ? IPTV.profiles.current() : null;
    var kid = !!(prof && prof.type === 'kid');
    items = items || MENU_ITEMS;

    function go(it) {
      if (it.action) { it.action(); return; }
      var name = it.screen || it.id, params = it.params;
      if (it.id === 'favs' && !ui.screens.favs) { name = 'home'; params = { view: 'favs' }; }
      if (it.id === 'profiles') {
        // Quitter un profil Enfant exige le PIN parent
        if (kid) ui.requireParent().then(function (ok) { if (ok) IPTV.app.leaveProfile(); });
        else IPTV.app.leaveProfile();
        return;
      }
      if (it.id === active) return;
      if (it.id === 'settings' && kid) {
        ui.requireParent().then(function (ok) { if (ok) ui.show(name, params, { replace: true }); });
        return;
      }
      ui.show(name, params, { replace: true });
    }

    var head = el('div.menu-head', {}, [
      el('div.menu-avatar', { html: prof ? avatarSvg(prof.avatar) : '' }),
      el('div.menu-name.menu-label', { text: prof ? prof.name : '' })
    ]);
    var list = el('div.menu-list', { 'data-nav-column': '' });
    items.forEach(function (it) {
      if (kid && it.id === 'guide') return;
      // Bascule de playlist : seulement s'il y en a plusieurs, jamais pour un profil Enfant
      if (it.id === 'playlist' && (kid || !IPTV.catalog || IPTV.catalog.sources().length < 2)) return;
      var b = el('button.menu-item' + (it.id === active ? '.active' : ''), { 'data-focus': '', 'data-menu-id': it.id, type: 'button' }, [
        el('span.menu-icon', { html: icon(it.icon || it.id) }),
        el('span.menu-label', { text: it.label || t(it.key) })
      ]);
      b.addEventListener('click', function () { go(it); });
      if (it.id === active) b.setAttribute('data-autofocus-menu', '');
      list.appendChild(b);
    });
    // Logo en haut du menu, sur chaque page (docs/logo-mark.png ; absent hors ligne : masqué)
    var logoImg = el('img.menu-logo-img', { src: IPTV.app.remoteBase() + 'logo-mark.png', alt: '' });
    var logo = el('div.menu-logo', {}, [logoImg, el('span.menu-label.menu-logo-txt', { text: t('app.name') })]);
    logoImg.addEventListener('error', function () { logo.style.display = 'none'; });
    var menu = el('nav.menu', {}, [el('div.menu-bg'), logo, head, list]);

    var seen = false;
    function onFocus(f) {
      if (!menu.isConnected) { if (seen) IPTV.bus.off('nav:focus', onFocus); return; }
      seen = true;
      menu.classList.toggle('open', menu.contains(f));
    }
    IPTV.bus.on('nav:focus', onFocus);
    return menu;
  };

  // =====================================================================
  // Chargement bloquant
  // =====================================================================
  /* Mascotte (le téléviseur du logo, d'après shell/logo-src.html) en SVG pour animer ses parties :
   * antennes qui gigotent, yeux qui clignent, sourire. Cadre en dégradé arc-en-ciel sans filtre (rapide à dessiner). */
  var MASCOT_SVG = '<svg class="mascot-svg" viewBox="196 96 632 632" xmlns="http://www.w3.org/2000/svg">' +
    '<defs><linearGradient id="mRing" x1="0" y1="0" x2="1" y2="1">' +
      '<stop offset="0" stop-color="#6CCB5F"/><stop offset=".22" stop-color="#F7D046"/><stop offset=".45" stop-color="#F28A3C"/>' +
      '<stop offset=".65" stop-color="#EC5A6E"/><stop offset=".82" stop-color="#9A5BE0"/><stop offset="1" stop-color="#4C86F0"/></linearGradient>' +
    '<linearGradient id="mSmile" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#F7C948"/><stop offset=".55" stop-color="#F28A3C"/><stop offset="1" stop-color="#EA4F7C"/></linearGradient></defs>' +
    '<g class="m-ant m-ant-l"><line x1="496" y1="236" x2="434" y2="150" stroke="#F2A13F" stroke-width="18" stroke-linecap="round"/><circle cx="428" cy="140" r="26" fill="#EE6A4D"/></g>' +
    '<g class="m-ant m-ant-r"><line x1="528" y1="236" x2="604" y2="138" stroke="#58B4EA" stroke-width="18" stroke-linecap="round"/><circle cx="610" cy="128" r="26" fill="#58B4EA"/></g>' +
    '<ellipse cx="512" cy="240" rx="64" ry="34" fill="#F5B942"/>' +
    '<path d="M 392 640 L 470 640 L 404 712 Z" fill="#5B7BE8" stroke="#5B7BE8" stroke-width="16" stroke-linejoin="round"/>' +
    '<path d="M 554 640 L 632 640 L 620 712 Z" fill="#E8507E" stroke="#E8507E" stroke-width="16" stroke-linejoin="round"/>' +
    '<path fill="url(#mRing)" fill-rule="evenodd" d="M 360 236 H 664 A 136 136 0 0 1 800 372 V 520 A 136 136 0 0 1 664 656 H 360 A 136 136 0 0 1 224 520 V 372 A 136 136 0 0 1 360 236 Z M 384 304 H 640 A 86 86 0 0 1 726 390 V 502 A 86 86 0 0 1 640 588 H 384 A 86 86 0 0 1 298 502 V 390 A 86 86 0 0 1 384 304 Z"/>' +
    '<path fill="#262B34" d="M 384 304 H 640 A 86 86 0 0 1 726 390 V 502 A 86 86 0 0 1 640 588 H 384 A 86 86 0 0 1 298 502 V 390 A 86 86 0 0 1 384 304 Z"/>' +
    '<g class="m-eyes"><path d="M 392 432 Q 428 384 464 432" fill="none" stroke="#4FB2EC" stroke-width="24" stroke-linecap="round"/>' +
    '<path d="M 560 432 Q 596 384 632 432" fill="none" stroke="#F7C948" stroke-width="24" stroke-linecap="round"/></g>' +
    '<path class="m-smile" d="M 420 488 Q 512 572 604 488" fill="none" stroke="url(#mSmile)" stroke-width="26" stroke-linecap="round"/>' +
    '</svg>';

  // Attente animée : la mascotte rebondit (ombre au sol), texte avec points qui défilent
  ui.mascotWait = function (text) {
    return el('div.waiter', {}, [
      el('div.waiter-bot', {}, [el('div.waiter-jump', { html: MASCOT_SVG }), el('div.waiter-shadow')]),
      el('div.waiter-text', {}, [document.createTextNode(text || ''), el('span.waiter-dots', {}, [el('i', { text: '.' }), el('i', { text: '.' }), el('i', { text: '.' })])])
    ]);
  };

  ui.loading = function (text) {
    return openModal(el('div.popup.loading-popup', {}, [el('div.spinner'), el('div.popup-title', { text: text || '' })]), {
      onKey: function () { return true; },
      onBack: function () { return true; }
    });
  };

  // =====================================================================
  // Bande-annonce YouTube plein écran
  // =====================================================================
  ui.playTrailer = function (id) {
    id = String(id || '').replace(/[^A-Za-z0-9_-]/g, '');
    if (!id) { ui.toast(IPTV.i18n.t('trailer.none')); return null; }
    var wait = el('div.trailer-wait', { text: IPTV.i18n.t('trailer.loading') });
    var hint = el('div.trailer-hint', { text: IPTV.i18n.t('trailer.close') });
    // Sur la TV (origine file://, sans Referer) YouTube refuse l'intégration (erreur 153) : relais docs/trailer.html en https
    var base = IPTV.app.remoteBase();
    var frame = el('iframe', {
      src: /^https:/.test(base) ? base + 'trailer.html?v=' + id
        : 'https://www.youtube.com/embed/' + id + '?autoplay=1&rel=0&modestbranding=1&playsinline=1&controls=1',
      width: '1920', height: '1080', frameborder: '0', tabindex: '-1', allowfullscreen: '', allow: 'autoplay; encrypted-media; fullscreen'
    });
    var layerEl = el('div.trailer-layer', { tabindex: '-1' }, [wait, frame, hint]);
    host().appendChild(layerEl);
    var closed = false, loadTimer = null, hintTimer = null, guardTimer = null;
    function grab() {
      if (closed) return;
      try {
        var a = document.activeElement;
        if (a && a !== layerEl && (a === frame || !layerEl.contains(a) || a.tagName === 'IFRAME')) {
          if (a.blur) a.blur();
          layerEl.focus({ preventScroll: true });
        } else if (!a || a === document.body) layerEl.focus({ preventScroll: true });
      } catch (e) { /* ignore */ }
    }
    function onWinBlur() {
      setTimeout(function () {
        if (closed) return;
        try { window.focus(); layerEl.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
      }, 0);
    }
    window.addEventListener('blur', onWinBlur);
    guardTimer = setInterval(grab, 500);
    var layer = { root: layerEl, focusFirst: false, onKey: null };
    function close() {
      if (closed) return;
      closed = true;
      clearTimeout(loadTimer);
      clearTimeout(hintTimer);
      clearInterval(guardTimer);
      window.removeEventListener('blur', onWinBlur);
      try { frame.src = 'about:blank'; } catch (e) { /* ignore */ }
      if (frame.parentNode) frame.parentNode.removeChild(frame);
      nav.remove(layer);
      if (layerEl.parentNode) layerEl.parentNode.removeChild(layerEl);
    }
    layer.onKey = function (code) {
      if (code === nav.KEYS.BACK) close();
      return true;
    };
    layer.onBack = function () { close(); return true; };
    frame.addEventListener('load', function () { clearTimeout(loadTimer); wait.style.display = 'none'; });
    loadTimer = setTimeout(function () {
      if (closed) return;
      ui.toast(IPTV.i18n.t('trailer.none'));
      close();
    }, 15000);
    hintTimer = setTimeout(function () { hint.style.opacity = '0'; }, 4000);
    nav.push(layer);
    try { layerEl.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
    return { close: close };
  };

  // Le lecteur (AVPlay) est un plan sous la page : html/body/#app doivent être transparents pendant la lecture.
  try {
    new MutationObserver(function () {
      document.documentElement.classList.toggle('playing', document.body.classList.contains('playing'));
    }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  } catch (e) { /* ignore */ }

  // =====================================================================
  // Aides communes aux écrans
  // =====================================================================
  ui.button = button;

  // Rafraîchissement forcé du catalogue + EPG ; btn = bouton à libeller pendant l'opération
  // (opts.label = libellé normal, opts.onDone = rappel après succès)
  var refreshing = false;
  ui.refreshPlaylist = function (btn, opts) {
    opts = opts || {};
    if (refreshing) return Promise.resolve(false);
    refreshing = true;
    var labelEl = btn && (btn.querySelector('.hr-label') || btn);
    var normal = opts.label || (labelEl ? labelEl.textContent : '');
    if (btn) btn.classList.add('busy');
    if (labelEl) labelEl.textContent = IPTV.i18n.t('settings.refreshing');
    function restore() {
      refreshing = false;
      if (btn) btn.classList.remove('busy');
      if (labelEl) labelEl.textContent = normal;
    }
    return IPTV.catalog.load({ force: true }).then(function () { return IPTV.epg.load({ force: true }); }).then(function () {
      restore();
      ui.toast(IPTV.i18n.t('settings.refreshDone'));
      if (opts.onDone) opts.onDone();
      return true;
    }, function (e) {
      restore();
      ui.toast(IPTV.i18n.t('source.error', { msg: (e && e.message) || String(e) }), 6000);
      return false;
    });
  };
  var epIds = {};

  ui.epCode = function (ep) { return 'S' + IPTV.util.pad(ep.season || 0) + 'E' + IPTV.util.pad(ep.episode || 0); };

  ui.seriesInfo = function (id) {
    return IPTV.catalog.seriesInfo(id).then(function (info) {
      var ids = [];
      (info.seasons || []).forEach(function (s) { s.episodes.forEach(function (e) { ids.push(e.id); }); });
      epIds[id] = ids;
      return info;
    });
  };
  ui.seriesStatus = function (item) { return IPTV.watch.seriesStatus(item.id, epIds[item.id]); };

  ui.flatEpisodes = function (info) {
    var out = [];
    (info.seasons || []).slice().sort(function (a, b) { return a.num - b.num; }).forEach(function (s) {
      s.episodes.slice().sort(function (a, b) { return a.episode - b.episode; }).forEach(function (e) { out.push(e); });
    });
    return out;
  };

  // Épisode à lancer : le plus récemment en cours, sinon le premier non vu, sinon le premier
  ui.nextEpisode = function (flat) {
    var best = null, bu = 0, i, w;
    for (i = 0; i < flat.length; i++) {
      if (IPTV.watch.status(flat[i].id) === 'progress') {
        w = IPTV.watch.get(flat[i].id);
        if (w && (w.updated || 0) >= bu) { bu = w.updated || 0; best = flat[i]; }
      }
    }
    if (best) return best;
    for (i = 0; i < flat.length; i++) if (IPTV.watch.status(flat[i].id) !== 'done') return flat[i];
    return flat[0] || null;
  };

  ui.playSeries = function (seriesId, o) {
    o = o || {};
    return ui.seriesInfo(seriesId).then(function (info) {
      var flat = ui.flatEpisodes(info), s = IPTV.catalog.byId(seriesId), ep = null, i;
      if (o.episodeId) { for (i = 0; i < flat.length; i++) if (flat[i].id === o.episodeId) ep = flat[i]; }
      if (!ep && o.season !== undefined && o.season !== null) { for (i = 0; i < flat.length; i++) if (flat[i].season === o.season) { ep = flat[i]; break; } }
      if (!ep) ep = ui.nextEpisode(flat);
      if (!ep) { ui.toast(t('error.generic')); return; }
      var po = { list: flat, seriesName: s ? s.name : '' };
      if (o.resume !== undefined) po.resume = o.resume;
      IPTV.player.play(ep, po);
    }, function () { ui.toast(t('error.generic')); });
  };

  ui.playItem = function (item, o) {
    o = o || {};
    var e = item._entry;
    if (e) {
      if (e.seriesId) return ui.playSeries(e.seriesId, { episodeId: e.itemId });
      var m = IPTV.catalog.byId(e.itemId);
      if (m) IPTV.player.play(m, {});
      return Promise.resolve();
    }
    if (item.kind === 'series') return ui.playSeries(item.id, {});
    IPTV.player.play(item, item.kind === 'live' && o.list ? { list: o.list } : {});
    return Promise.resolve();
  };

  ui.openItem = function (item, o) {
    if (item.kind === 'live') ui.playItem(item, o);
    else ui.show('detail', { id: item.id });
  };

  ui.isSeen = function (item) {
    if (item.kind === 'series') return ui.seriesStatus(item) === 'done';
    return IPTV.watch.status(item.id) === 'done';
  };

  ui.setSeen = function (item, done) {
    if (item.kind === 'series') {
      return ui.seriesInfo(item.id).then(function (info) { IPTV.watch.markMany(ui.flatEpisodes(info), done); });
    }
    var meta = null;
    if (done) {
      meta = item.kind === 'episode'
        ? { kind: 'episode', seriesId: item.seriesId, season: item.season, episode: item.episode, name: item.name }
        : { kind: 'movie', name: item.name };
    }
    IPTV.watch.mark(item.id, done, meta);
    return Promise.resolve();
  };

  ui.toggleFav = function (item) {
    var on = IPTV.profiles.toggleFav(item.id);
    ui.toast(t(on ? 'toast.favAdded' : 'toast.favRemoved', { name: item.name }));
    return on;
  };

  // Appui long OK sur une affiche : bascule le favori, toast, badges à jour
  ui.toggleFavorite = function (item, root) {
    if (!item || item._prog) return null;
    var on = ui.toggleFav(item);
    ui.refreshBadges(root || ui.root || document);
    return on;
  };

  // Menu contextuel (appui long OK). o.list = liste de chaînes pour le zapping
  ui.itemMenu = function (item, o) {
    o = o || {};
    var live = item.kind === 'live';
    var seen = !live && ui.isSeen(item);
    var list = [
      { label: t('btn.play'), value: 'play' },
      { label: t(IPTV.profiles.isFav(item.id) ? 'btn.unfav' : 'btn.fav'), value: 'fav' }
    ];
    if (!live) {
      list.push({ label: t(seen ? 'btn.markUnseen' : 'btn.markSeen'), value: 'seen' });
      list.push({ label: t('btn.details'), value: 'detail' });
    }
    return ui.popup({ title: item.name, list: list }).then(function (v) {
      if (v === 'play') ui.playItem(item, o);
      else if (v === 'fav') ui.toggleFav(item);
      else if (v === 'seen') ui.setSeen(item, !seen);
      else if (v === 'detail') ui.show('detail', { id: item._entry && item._entry.seriesId ? item._entry.seriesId : item.id });
      return v;
    });
  };

  // ---------- Catégories : masquage / ordre (settings.hiddenCats / settings.catOrder) ----------
  function settingsGet() { return IPTV.store.get('settings', {}) || {}; }
  ui.catHidden = function (kind) { var s = settingsGet(); return (s.hiddenCats && s.hiddenCats[kind]) || []; };
  ui.catOrdered = function (kind) {
    var order = (settingsGet().catOrder || {})[kind] || [];
    return IPTV.catalog.allCategories(kind).slice().sort(function (a, b) {
      var ia = order.indexOf(a.id), ib = order.indexOf(b.id);
      if (ia < 0) ia = 1e6;
      if (ib < 0) ib = 1e6;
      return ia - ib;
    });
  };
  ui.catSetHidden = function (kind, id, hide) {
    var s = settingsGet(); s.hiddenCats = s.hiddenCats || {};
    var l = (s.hiddenCats[kind] || []).filter(function (x) { return x !== id; });
    if (hide) l.push(id);
    s.hiddenCats[kind] = l;
    IPTV.store.set('settings', s);
  };
  // Masque/affiche plusieurs catégories en une seule écriture de stockage
  ui.catSetHiddenMany = function (kind, ids, hide) {
    var s = settingsGet(); s.hiddenCats = s.hiddenCats || {};
    var l = (s.hiddenCats[kind] || []).filter(function (x) { return ids.indexOf(x) < 0; });
    if (hide) l = l.concat(ids);
    s.hiddenCats[kind] = l;
    IPTV.store.set('settings', s);
  };
  ui.catMove = function (kind, id, delta) {
    var ids = ui.catOrdered(kind).map(function (c) { return c.id; });
    var i = ids.indexOf(id), j = i + delta;
    if (i < 0 || j < 0 || j >= ids.length) return false;
    ids.splice(i, 1); ids.splice(j, 0, id);
    var s = settingsGet(); s.catOrder = s.catOrder || {};
    s.catOrder[kind] = ids;
    IPTV.store.set('settings', s);
    return true;
  };

})(window.IPTV);


/* ---- ui/screens/profiles.js ---- */
(function (IPTV) {
  'use strict';
  var el = IPTV.util.el;
  var ui = IPTV.ui;
  function t(k, v) { return IPTV.i18n.t(k, v); }

  var LOCK_SVG = '<svg viewBox="0 0 24 24" width="30" height="30" fill="#fff"><path d="M17 9V7a5 5 0 0 0-10 0v2H5v12h14V9zM9 7a3 3 0 0 1 6 0v2H9z"/></svg>';
  var PLUS_SVG = '<svg viewBox="0 0 24 24" width="96" height="96" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round"><path d="M12 4v16M4 12h16"/></svg>';
  var EDIT_SVG = '<svg viewBox="0 0 24 24" width="64" height="64" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>';

  function goBack() { if (!ui.back()) IPTV.app.showProfiles(); }

  // =====================================================================
  // Choix du profil
  // =====================================================================
  ui.screens.profiles = {
    render: function () {
      var manage = false;
      var list = IPTV.profiles.list();
      var last = IPTV.store.get('lastProfile');
      var tiles = el('div.prof-grid');
      var logo = el('img.prof-logo', { src: IPTV.app.remoteBase() + 'logo.png', alt: '' });
      logo.addEventListener('error', function () { logo.style.display = 'none'; });
      var root = el('div.prof-screen', {}, [
        logo,
        el('h1.prof-title', { text: t('profiles.who') }),
        tiles
      ]);
      var manageBtn = ui.button(t('profiles.manage'), { class: 'btn prof-manage' }, function () {
        manage = !manage;
        root.classList.toggle('managing', manage);
        manageBtn.textContent = t(manage ? 'profiles.done' : 'profiles.manage');
      });

      /* Profil choisi : l'avatar saute avec un anneau, le reste s'efface, une onde de couleur jaillit de l'avatar
       * et remplit l'écran ; l'accueil s'affiche dessous puis l'onde s'estompe (CSS .chosen / .leaving / .burst). */
      var leaving = false;
      function go(p, tile) {
        if (leaving) return;
        leaving = true;
        tile.classList.add('chosen');
        root.classList.add('leaving');
        // Centre de l'avatar dans le repère 1920×1080 de l'appli (le banc de dev met l'appli à l'échelle)
        var host = ui.root, hr = host.getBoundingClientRect(), k = hr.width / 1920 || 1;
        var ar = tile.querySelector('.prof-avatar').getBoundingClientRect();
        var burst = el('div.burst');
        burst.style.left = Math.round((ar.left + ar.width / 2 - hr.left) / k) + 'px';
        burst.style.top = Math.round((ar.top + ar.height / 2 - hr.top) / k) + 'px';
        host.appendChild(burst);
        setTimeout(function () { burst.classList.add('go'); }, 260);
        // L'onde remplit l'écran : la mascotte fait patienter pendant que l'accueil se prépare (catalogue, rangées)
        var wait = ui.mascotWait(t('profiles.preparing'));
        setTimeout(function () { host.appendChild(wait); }, 760);
        setTimeout(function () {
          // Deux images dessinées d'abord : la mascotte tourne déjà quand le calcul de l'accueil occupe la TV
          requestAnimationFrame(function () { requestAnimationFrame(function () {
            var started = Date.now();
            var done = function () {
              root.classList.remove('leaving'); tile.classList.remove('chosen'); leaving = false;
              // Accueil prêt : son arrivée est rejouée au moment où l'onde s'efface
              var cur = ui.current(), home = cur && cur.el;
              if (home && home.classList.contains('home')) { home.classList.remove('arrive'); void home.offsetWidth; home.classList.add('arrive'); }
              wait.classList.add('out'); burst.classList.add('out');
              setTimeout(function () {
                if (wait.parentNode) wait.parentNode.removeChild(wait);
                if (burst.parentNode) burst.parentNode.removeChild(burst);
              }, 700);
            };
            Promise.resolve(IPTV.app.enterProfile(p.id, { quiet: true })).then(function () {
              // Toujours au moins un rebond complet de la mascotte (pas d'apparition éclair)
              setTimeout(done, Math.max(0, 700 - (Date.now() - started)));
            }, done);
          }); });
        }, 900);
      }
      function enter(p, tile) {
        if (p.pin) {
          ui.pinPrompt(t('pin.enter'), { check: function (pin) { return IPTV.profiles.checkPin(p.id, pin); } }).then(function (pin) {
            if (pin !== null) go(p, tile);
          });
        } else go(p, tile);
      }

      list.forEach(function (p) {
        var b = el('button.prof-tile', { 'data-focus': '', type: 'button' }, [
          el('div.prof-avatar', { html: IPTV.avatars.get(p.avatar) }),
          p.pin ? el('div.prof-lock', { html: LOCK_SVG }) : null,
          el('div.prof-editmark', { html: EDIT_SVG }),
          el('div.prof-name', { text: p.name }),
          p.type === 'kid' ? el('div.prof-kid', { text: t('profile.kid') }) : null
        ]);
        if (p.id === last) b.setAttribute('data-autofocus', '');
        b.addEventListener('click', function () {
          if (manage) {
            ui.requireParent().then(function (ok) { if (ok) ui.show('profileEdit', { id: p.id }); });
          } else enter(p, b);
        });
        tiles.appendChild(b);
      });

      var add = el('button.prof-tile.prof-add', { 'data-focus': '', type: 'button' }, [
        el('div.prof-avatar', { html: PLUS_SVG }),
        el('div.prof-name', { text: t('profiles.add') })
      ]);
      add.addEventListener('click', function () {
        ui.requireParent().then(function (ok) { if (ok) ui.show('profileEdit', {}); });
      });
      tiles.appendChild(add);

      root.appendChild(el('div.prof-foot', {}, manageBtn));
      return root;
    },
    onBack: function () { return true; } // on ne quitte pas l'écran de choix par Retour
  };

  // =====================================================================
  // Création / modification d'un profil
  // =====================================================================
  ui.screens.profileEdit = {
    render: function (params) {
      params = params || {};
      var existing = params.id ? IPTV.profiles.get(params.id) : null;
      var n = IPTV.profiles.list().length;
      var st = {
        name: existing ? existing.name : t('profile.nameDefault', { n: n + 1 }),
        avatar: existing ? existing.avatar : IPTV.avatars.list()[n % IPTV.avatars.list().length].id,
        type: existing ? existing.type : (params.first ? 'adult' : 'adult'),
        pin: existing ? existing.pin : null
      };

      var preview = el('div.pe-preview-img');
      var previewName = el('div.pe-preview-name');
      var nameVal = el('span.pe-val');
      var pinVal = el('span.pe-val');
      var avatarBtns = [];

      function paint() {
        preview.innerHTML = IPTV.avatars.get(st.avatar);
        previewName.textContent = st.name;
        nameVal.textContent = st.name;
        pinVal.textContent = st.pin ? t('profile.pinSet') + ' ••••' : t('profile.none');
        avatarBtns.forEach(function (b) { b.classList.toggle('on', b._id === st.avatar); });
        adultBtn.classList.toggle('on', st.type === 'adult');
        kidBtn.classList.toggle('on', st.type === 'kid');
        pinClear.style.display = st.pin ? '' : 'none';
      }

      var nameRow = el('button.pe-row', { 'data-focus': '', type: 'button' }, [el('span.pe-lbl', { text: t('profile.name') }), nameVal]);
      nameRow.addEventListener('click', function () {
        ui.keyboard(st.name, { title: t('profile.name') }).then(function (v) {
          if (v !== null && String(v).trim()) { st.name = String(v).trim().slice(0, 20); paint(); }
        });
      });

      var adultBtn = ui.button(t('profile.adult'), { class: 'btn pe-toggle' }, function () { st.type = 'adult'; paint(); });
      var kidBtn = ui.button(t('profile.kid'), { class: 'btn pe-toggle' }, function () { st.type = 'kid'; paint(); });
      var typeRow = el('div.pe-line', {}, [el('span.pe-lbl', { text: t('profile.type') }), adultBtn, kidBtn]);

      var pinRow = el('button.pe-row', { 'data-focus': '', type: 'button' }, [el('span.pe-lbl', { text: t('profile.pin') }), pinVal]);
      pinRow.addEventListener('click', function () {
        ui.pinPrompt(t('pin.enter')).then(function (a) {
          if (a === null) return null;
          return ui.pinPrompt(t('pin.confirm')).then(function (b) {
            if (b === null) return;
            if (a === b) { st.pin = a; paint(); } else ui.toast(t('profile.pinMismatch'));
          });
        });
      });
      var pinClear = ui.button(t('profile.pinRemove'), { class: 'btn pe-small' }, function () { st.pin = null; paint(); nav.focus(pinRow); });
      var nav = IPTV.nav;

      var grid = el('div.pe-avatars', { 'data-scroll-y': '' });
      IPTV.avatars.list().forEach(function (a) {
        var b = el('button.pe-av', { 'data-focus': '', type: 'button', html: a.svg });
        b._id = a.id;
        b.addEventListener('click', function () { st.avatar = a.id; paint(); });
        avatarBtns.push(b);
        grid.appendChild(b);
      });

      function save() {
        if (!String(st.name).trim()) { ui.toast(t('profile.nameEmpty')); return; }
        if (existing) IPTV.profiles.update(existing.id, { name: st.name, avatar: st.avatar, type: st.type, pin: st.pin });
        else {
          var np = IPTV.profiles.create({ name: st.name, avatar: st.avatar, type: st.type, pin: st.pin });
          // étape facultative : choix des goûts, puis retour là où l'on était avant la création
          ui.show('likes', { profileId: np.id, onDone: goBack }, { replace: true });
          return;
        }
        goBack();
      }

      var saveBtn = ui.button(t('profile.save'), { class: 'btn primary' }, save);
      var buttons = [saveBtn];
      if (existing) {
        buttons.push(ui.button(t('profile.delete'), { class: 'btn danger' }, function () {
          ui.popup({
            title: t('profile.delete'),
            body: t('profile.deleteConfirm', { name: existing.name }),
            buttons: [{ label: t('btn.cancel'), value: false }, { label: t('btn.delete'), value: true }]
          }).then(function (ok) {
            if (!ok) return;
            IPTV.profiles.remove(existing.id);
            goBack();
          });
        }));
      }
      if (existing) buttons.push(ui.button(t('likes.title'), { class: 'btn' }, function () { ui.show('likes', { profileId: existing.id }); }));
      buttons.push(ui.button(t('btn.cancel'), { class: 'btn' }, function () { goBack(); }));

      var root = el('div.pe-screen', {}, [
        el('h1.pe-title', { text: t(existing ? 'profiles.edit' : 'profile.new') }),
        el('div.pe-body', {}, [
          el('div.pe-preview', {}, [preview, previewName]),
          el('div.pe-form', {}, [
            nameRow, typeRow,
            el('div.pe-line', {}, [pinRow, pinClear]),
            el('div.pe-lbl.pe-avlbl', { text: t('profile.avatar') }),
            grid
          ])
        ]),
        el('div.pe-buttons', {}, buttons)
      ]);
      paint();
      return root;
    },
    onBack: function (/* défaut : ui.back */) {
      if (!ui.back()) IPTV.app.showProfiles();
      return true;
    }
  };
})(window.IPTV);


/* ---- ui/screens/setup.js ---- */
(function (IPTV) {
  'use strict';
  var el = IPTV.util.el;
  var ui = IPTV.ui;
  function t(k, v) { return IPTV.i18n.t(k, v); }

  // =====================================================================
  // Première configuration
  // =====================================================================
  function askPin() {
    return ui.pinPrompt(t('pin.create')).then(function (a) {
      if (a === null) return null;
      return ui.pinPrompt(t('pin.confirm')).then(function (b) {
        if (b === null) return null;
        if (a !== b) { ui.toast(t('pin.mismatch')); return askPin(); }
        return a;
      });
    });
  }

  ui.screens.setup = {
    render: function () {
      var go = ui.button(t('setup.start'), { class: 'btn primary setup-go', 'data-autofocus': '' }, function () {
        var step = IPTV.profiles.parentPin.isSet() ? Promise.resolve('keep') : askPin();
        step.then(function (pin) {
          if (pin === null) return;
          if (pin !== 'keep') IPTV.profiles.parentPin.set(pin);
          ui.show('sourceEdit', { onDone: function () { IPTV.app.afterSetup(); } });
        });
      });
      // Logo publié avec l'appli (docs/logo.png) ; sans réseau : le nom en texte
      var sub = el('div.setup-sub', { text: t('app.name') });
      var logo = el('img.setup-logo', { src: IPTV.app.remoteBase() + 'logo.png', alt: '' });
      logo.addEventListener('load', function () { sub.style.display = 'none'; });
      logo.addEventListener('error', function () { logo.style.display = 'none'; });
      return el('div.setup-screen', {}, [
        el('div.setup-card', {}, [
          logo,
          el('h1.setup-title', { text: t('setup.welcome') }),
          sub,
          el('p.setup-text', { text: t('setup.intro') }),
          el('p.setup-text.dim', { text: t('setup.pinInfo') }),
          go
        ])
      ]);
    },
    onBack: function () { return true; }
  };

  // =====================================================================
  // Ajout / modification d'une playlist
  // =====================================================================
  ui.screens.sourceEdit = {
    render: function (params) {
      params = params || {};
      var srcs = IPTV.catalog.sources();
      var existing = null, i;
      if (params.id) for (i = 0; i < srcs.length; i++) if (srcs[i].id === params.id) existing = srcs[i];
      var st = existing ? {
        name: existing.name || '', type: existing.type || 'm3u', url: existing.url || '', server: existing.server || '',
        username: existing.username || '', password: existing.password || '', epgUrl: existing.epgUrl || ''
      } : { name: t('source.nameDefault'), type: 'm3u', url: '', server: '', username: '', password: '', epgUrl: '' };
      var savedId = existing ? existing.id : null;

      var fields = {};
      var fieldDefs = [
        { key: 'name', label: 'source.name', types: ['m3u', 'xtream'] },
        { key: 'url', label: 'source.url', types: ['m3u'] },
        { key: 'server', label: 'source.server', types: ['xtream'] },
        { key: 'username', label: 'source.user', types: ['xtream'] },
        { key: 'password', label: 'source.pass', types: ['xtream'], secret: true },
        { key: 'epgUrl', label: 'source.epg', types: ['m3u', 'xtream'] }
      ];
      var form = el('div.se-form');
      var m3uBtn, xtBtn;

      function show(def) {
        var v = st[def.key] || '';
        if (def.secret && v) return new Array(v.length + 1).join('•');
        return v || '—';
      }
      function paint() {
        m3uBtn.classList.toggle('on', st.type === 'm3u');
        xtBtn.classList.toggle('on', st.type === 'xtream');
        fieldDefs.forEach(function (d) {
          var f = fields[d.key];
          f.row.style.display = d.types.indexOf(st.type) >= 0 ? '' : 'none';
          f.val.textContent = show(d);
        });
      }

      m3uBtn = ui.button(t('source.m3u'), { class: 'btn se-toggle' }, function () { st.type = 'm3u'; paint(); });
      xtBtn = ui.button(t('source.xtream'), { class: 'btn se-toggle' }, function () { st.type = 'xtream'; paint(); });
      var typeRow = el('div.se-line', {}, [el('span.pe-lbl', { text: t('source.type') }), m3uBtn, xtBtn]);

      fieldDefs.forEach(function (d) {
        var val = el('span.pe-val');
        var row = el('button.pe-row', { 'data-focus': '', type: 'button' }, [el('span.pe-lbl', { text: t(d.label) }), val]);
        row.addEventListener('click', function () {
          ui.keyboard(st[d.key] || '', { title: t(d.label), secret: !!d.secret }).then(function (v) {
            if (v !== null) { st[d.key] = d.key === 'password' ? v : v.trim(); paint(); }
          });
        });
        fields[d.key] = { row: row, val: val };
      });

      form.appendChild(fields.name.row);
      form.appendChild(typeRow);
      ['url', 'server', 'username', 'password', 'epgUrl'].forEach(function (k) { form.appendChild(fields[k].row); });

      function done() {
        if (params.onDone) params.onDone(); else if (!ui.back()) IPTV.app.showProfiles();
      }

      function save() {
        var ok = st.name && (st.type === 'm3u' ? st.url : (st.server && st.username && st.password));
        if (!ok) { ui.toast(t('source.missing')); return; }
        var src = { id: savedId || IPTV.util.uid(), name: st.name, type: st.type, epgUrl: st.epgUrl || '', enabled: existing ? existing.enabled !== false : true };
        if (st.type === 'm3u') src.url = st.url;
        else { src.server = st.server; src.username = st.username; src.password = st.password; }
        var list = IPTV.catalog.sources().filter(function (s) { return s.id !== src.id; });
        list.push(src);
        // conserve l'ordre si modification
        if (existing) list = IPTV.catalog.sources().map(function (s) { return s.id === src.id ? src : s; });
        IPTV.catalog.saveSources(list);
        // Nouvelle playlist : c'est elle qu'on veut voir (les autres restent enregistrées)
        var prevActive = IPTV.catalog.activeId();
        if (!existing) IPTV.catalog.setActive(src.id);
        savedId = src.id;
        var ld = ui.loading(t('source.loading'));
        IPTV.catalog.load({ force: true }).then(function () {
          ld.close();
          try { IPTV.epg.load({ force: true }); } catch (e) { /* EPG facultatif */ }
          done();
        }, function (e) {
          ld.close();
          ui.popup({
            title: t('error.generic'),
            body: t('source.error', { msg: (e && e.message) || String(e) }),
            buttons: [{ label: t('btn.fix'), value: 'fix', primary: true }, { label: t('btn.ignore'), value: 'ignore' }]
          }).then(function (v) {
            if (v !== 'ignore') return;
            // Playlist injoignable gardée en réserve : on reste sur celle d'avant
            if (!existing && prevActive && prevActive !== src.id) IPTV.catalog.setActive(prevActive);
            done();
          });
        });
      }

      var demo = ui.button(t('setup.demo'), { class: 'btn' }, function () {
        st.type = 'm3u'; st.name = 'Démo'; st.url = IPTV.app.demoUrl(); st.epgUrl = ''; paint(); save(); // ajoute et charge directement (avant : il fallait deviner d'appuyer sur Enregistrer)
      });
      var buttons = el('div.se-buttons', {}, [
        ui.button(t('source.save'), { class: 'btn primary' }, save),
        demo,
        ui.button(t('btn.cancel'), { class: 'btn' }, function () { if (!ui.back()) done(); })
      ]);

      var root = el('div.se-screen', {}, [
        el('h1.pe-title', { text: t(existing ? 'source.edit' : 'setup.addSource') }),
        form, buttons
      ]);
      paint();
      return root;
    },
    onBack: function () {
      if (!ui.back()) return true;
      return true;
    }
  };
})(window.IPTV);


/* ---- ui/screens/home.js ---- */
(function (IPTV) {
  'use strict';
  var el = IPTV.util.el;
  var ui = IPTV.ui, nav = IPTV.nav, bus = IPTV.bus;
  function t(k, v) { return IPTV.i18n.t(k, v); }

  var BUS_EVENTS = ['catalog:updated', 'watch:changed', 'newcontent:changed', 'favs:changed', 'player:closed', 'trending:updated'];

  // Contenu des rangées pour le profil courant
  function buildRows() {
    var C = IPTV.catalog, W = IPTV.watch, rows = [], list;

    list = [];
    W.continueList().forEach(function (e) {
      var base = e.seriesId ? C.byId(e.seriesId) : C.byId(e.itemId);
      if (!base || !C.visible(base)) return; // catégorie masquée ou retirée du profil Enfant
      var it = Object.assign({}, base, { _entry: e });
      if (e.seriesId) it.name = base.name + ' · ' + ui.epCode({ season: e.season, episode: e.episode });
      list.push(it);
    });
    // Puis les séries dont l'épisode suivant (pas encore vu) est disponible
    var inRow = {};
    list.forEach(function (it) { if (it._entry.seriesId) inRow[it._entry.seriesId] = true; });
    W.upNext().forEach(function (e) {
      var base = C.byId(e.seriesId);
      if (!base || inRow[base.id] || !C.visible(base)) return;
      inRow[base.id] = true;
      var ep = C.episodeInfo(e.itemId);
      var it = Object.assign({}, base, { _entry: e });
      it.name = base.name + ' · ' + (ep ? ui.epCode({ season: ep.season, episode: ep.episode }) : t('home.nextEp'));
      list.push(it);
    });
    rows.push({ key: 'continue', title: t('home.continue'), items: list, continueRow: true });

    list = [];
    IPTV.newcontent.alerts().forEach(function (a) {
      var s = C.byId(a.seriesId);
      if (s && C.visible(s) && list.indexOf(s) < 0) list.push(s);
    });
    rows.push({ key: 'newSeasons', title: t('home.newSeasons'), items: list });

    rows.push({ key: 'reco', title: t('home.reco'), items: IPTV.reco.recommended(20) });

    // Top 10 du moment (tendances TMDB de la semaine présentes dans la playlist), numérotés
    rows.push({ key: 'topSeries', title: t('home.topSeries'), items: IPTV.trending.top('series', 10), ranked: true });
    rows.push({ key: 'topMovies', title: t('home.topMovies'), items: IPTV.trending.top('movie', 10), ranked: true });

    IPTV.reco.becauseYouWatched(3).forEach(function (r, i) {
      rows.push({ key: 'because' + i, title: t('home.because', { title: r.title }), items: r.items });
    });

    rows.push({ key: 'recent', title: t('home.recent'), items: IPTV.reco.recentlyAdded(30) });

    list = [];
    // Un même favori peut être mémorisé sous l'id d'une version et sous l'id du groupe : affiché une fois
    IPTV.profiles.favs().forEach(function (id) { var it = IPTV.profiles.favItem(id); if (it && C.visible(it) && list.indexOf(it) < 0) list.push(it); });
    rows.push({ key: 'favs', title: t('home.favs'), items: list, favRow: true });

    return rows.filter(function (r) { return r.items && r.items.length; });
  }

  // Signature du contenu des rangées (détecte les changements pendant que l'accueil est caché)
  function rowsSig(rows) {
    return rows.map(function (r) {
      return r.key + ':' + r.items.map(function (it) {
        var e = it._entry;
        return it.id + (e ? '@' + e.season + '.' + e.episode + '.' + Math.round(e.pos || 0) : '');
      }).join(',');
    }).join('|');
  }

  var active = null;
  ui.screens.home = {
    keepAlive: true,
    render: function () {
      var kid = IPTV.kids.active();
      var heroImg = el('div.hero-img');
      var heroTitle = el('div.hero-title');
      var heroMeta = el('div.hero-meta');
      var heroPlot = el('div.hero-plot');
      var hero = el('div.hero', {}, [heroImg, el('div.hero-shade'), el('div.hero-text', {}, [heroTitle, heroMeta, heroPlot])]);
      var rowsBox = el('div.home-rows', { 'data-scroll-y': '' });
      var empty = el('div.home-empty', { text: t('home.empty') });
      var refreshBtn = el('button.home-refresh', { 'data-focus': '', type: 'button' }, [
        el('span.hr-icon', { text: '⟳' }),
        el('span.hr-label', { text: t('home.refresh') })
      ]);
      refreshBtn.addEventListener('click', function () {
        // l'accueil se reconstruit via 'catalog:updated' (rangées) ; le focus reste sur le bouton
        ui.refreshPlaylist(refreshBtn, { label: t('home.refresh'), onDone: function () { if (root.isConnected) refresh(); } });
      });
      var root = el('div.home' + (kid ? '.home-kid' : ''), {}, [hero, refreshBtn, rowsBox, empty, ui.menu(null, 'home')]);
      var rowEls = {};
      var curHero = null;

      function setHero(item) {
        if (!item || item === curHero) return;
        curHero = item;
        var img = item.backdrop || item.cover || item.logo || '';
        // Grande image décodée à part (decode) avant d'être posée : la TV ne bloque plus les flèches pendant le décodage
        if (!img) heroImg.style.backgroundImage = 'none';
        else {
          var pre = new Image(), url = 'url("' + String(img).replace(/"/g, '%22') + '")';
          var put = function () { if (curHero === item) heroImg.style.backgroundImage = url; };
          pre.src = img;
          if (pre.decode) pre.decode().then(put, put); else { pre.onload = put; pre.onerror = put; }
        }
        heroImg.classList.toggle('contain', item.kind === 'live');
        heroTitle.textContent = item.name || '';
        var meta = [];
        if (item.kind === 'live') {
          var np = IPTV.epg.now(item);
          if (np) { meta.push(IPTV.util.fmtClock(np.start) + ' – ' + IPTV.util.fmtClock(np.stop)); meta.push(np.title); }
        } else {
          if (item.year) meta.push(item.year);
          if (item.rating) meta.push('★ ' + item.rating);
          if (item.genres && item.genres.length) meta.push(item.genres.slice(0, 3).join(', '));
        }
        heroMeta.textContent = meta.join('  ·  ');
        heroPlot.textContent = item.plot || '';
      }

      var heroTimer = null;
      function onFocus(f) {
        if (!root.isConnected) { bus.off('nav:focus', onFocus); return; }
        if (!f || !f._item || !rowsBox.contains(f)) return;
        clearTimeout(heroTimer);
        // Grande image du haut changée seulement à l'arrêt : en parcourant une rangée, la TV ne la redessine pas à chaque pas
        heroTimer = setTimeout(function () { setHero(f._item); }, 450);
      }
      bus.on('nav:focus', onFocus);

      function makeRow(r) {
        var size = kid ? 'kid' : 'poster';
        var opts = {
          size: size,
          seriesStatus: ui.seriesStatus,
          onSelect: function (item) {
            if (item._entry) ui.playItem(item);
            else ui.openItem(item, { list: r.favRow ? favChannels() : null });
          },
          onLongOk: function (item) {
            ui.toggleFavorite(item, root); // la rangée « Mes favoris » suit via favs:changed
          },
          itemOpts: function (item) {
            var o = {};
            if (r.ranked) o.rank = r.items.indexOf(item) + 1;
            if (item.kind === 'live') o.size = 'channel';
            if (item._entry) {
              var e = item._entry;
              o.progress = e.dur > 0 ? e.pos / e.dur : undefined;
              if (e.seriesId) o.seriesStatus = 'progress';
              o.ribbon = null;
            }
            return o;
          }
        };
        return ui.row(r.title, r.items, opts);
      }

      function favChannels() {
        return IPTV.profiles.favs().map(function (id) { return IPTV.profiles.favItem(id); })
          .filter(function (it, i, a) { return it && it.kind === 'live' && a.indexOf(it) === i; });
      }

      function fill() {
        rowsBox.textContent = '';
        rowEls = {};
        var rows = buildRows();
        rows.forEach(function (r) {
          var re = makeRow(r);
          re._key = r.key;
          rowEls[r.key] = re;
          rowsBox.appendChild(re);
        });
        empty.style.display = rows.length ? 'none' : '';
        // À l'arrivée sur l'accueil : première affiche de la première rangée (pas le bouton en haut à droite)
        var first = rowsBox.querySelector('[data-item-id]');
        if (first) first.setAttribute('data-autofocus', '');
        root._sig = rowsSig(rows);
        return rows;
      }

      // Reconstruit les rangées en gardant le focus (même élément, sinon même position)
      function refresh() {
        var f = nav.current();
        var inRows = f && rowsBox.contains(f);
        var id = inRows && f._item ? f._item.id : null;
        var rowKey = null, idx = 0;
        if (inRows) {
          var re = f.closest('[data-row]');
          rowKey = re ? re._key : null;
          idx = re ? Array.prototype.indexOf.call(re.querySelector('.row-track').children, f) : 0;
        }
        var scroll = rowsBox.scrollTop;
        var keys = Object.keys(rowEls);
        fill();
        rowsBox.scrollTop = scroll;
        if (!inRows) return;
        var target = null, list = rowsBox.querySelectorAll('[data-item-id]'), i;
        var sameRow = rowKey && rowEls[rowKey] ? rowEls[rowKey] : null;
        if (sameRow) {
          var cards = sameRow.querySelectorAll('[data-item-id]');
          for (i = 0; i < cards.length; i++) if (cards[i]._item.id === id) { target = cards[i]; break; }
          if (!target && cards.length) target = cards[Math.min(idx, cards.length - 1)];
        }
        if (!target) {
          // rangée disparue : la rangée la plus proche dans l'ancien ordre
          var ki = keys.indexOf(rowKey), j;
          for (j = ki + 1; j < keys.length && !target; j++) if (rowEls[keys[j]]) target = rowEls[keys[j]].querySelector('[data-item-id]');
          for (j = ki - 1; j >= 0 && !target; j--) if (rowEls[keys[j]]) target = rowEls[keys[j]].querySelector('[data-item-id]');
        }
        if (!target && list.length) target = list[0];
        if (target) nav.focus(target); else nav.focusFirst(root);
      }

      var timer = null, dirty = false;
      function schedule() {
        if (IPTV.player.isOpen()) { dirty = true; return; }
        clearTimeout(timer);
        timer = setTimeout(function () { if (root.isConnected) { dirty = false; refresh(); } }, 250);
      }
      function onEvt(d) { if (!root.isConnected) return; schedule(); }
      function onClosed() { if (root.isConnected && dirty) schedule(); else if (root.isConnected) schedule(); }

      root._on = function () {
        BUS_EVENTS.forEach(function (ev) { bus.on(ev, ev === 'player:closed' ? onClosed : onEvt); });
      };
      root._off = function () {
        BUS_EVENTS.forEach(function (ev) { bus.off(ev, ev === 'player:closed' ? onClosed : onEvt); });
        clearTimeout(timer); clearTimeout(heroTimer);
      };

      // Retour sur l'écran conservé : reconstruit seulement si le contenu a changé
      root._resume = function () {
        var scroll = rowsBox.scrollTop;
        if (rowsSig(buildRows()) !== root._sig) { fill(); rowsBox.scrollTop = scroll; }
        ui.refreshBadges(root);
      };

      fill();
      IPTV.trending.refresh(); // liste de la semaine (12 h) : l'accueil se complète via 'trending:updated'
      return root;
    },

    onShow: function (root, params, returning) {
      active = root;
      root._on();
      if (returning && root._resume) root._resume();
      ui.colorHints([{ color: 'red', label: t('hint.fav') }, { color: 'green', label: t('hint.seen') }]);
    },

    onHide: function () {
      if (active && active._off) active._off();
      active = null;
    },

    onKey: function (code) {
      var K = nav.KEYS;
      if (code !== K.RED && code !== K.GREEN) return false;
      var f = nav.current(), cur = ui.current();
      if (!f || !f._item || !cur || !cur.el.contains(f)) return false;
      var item = f._item;
      if (code === K.RED) {
        ui.toggleFav(item);
        ui.refreshBadges(cur.el);
      } else {
        ui.setSeen(item, !ui.isSeen(item)).then(function () { if (cur.el.isConnected) ui.refreshBadges(cur.el); });
      }
      return true;
    },

    onBack: function () {
      var f = nav.current(), cur = ui.current();
      if (f && cur && !f.closest('.menu')) {
        var m = cur.el.querySelector('.menu-item.active');
        if (m) { nav.focus(m); return true; }
      }
      return false;
    }
  };
})(window.IPTV);


/* ---- ui/screens/browse.js ---- */
(function (IPTV) {
  'use strict';
  var el = IPTV.util.el;
  var ui = IPTV.ui, nav = IPTV.nav, bus = IPTV.bus;
  function t(k, v) { return IPTV.i18n.t(k, v); }

  var PAGE = 60;

  // name d'écran → { kind catalogue, menu actif }
  var DEFS = {
    live: { kind: 'live', size: 'channel' },
    movies: { kind: 'movie', size: 'poster' },
    series: { kind: 'series', size: 'poster' },
    favs: { kind: 'favs', size: 'poster' }
  };

  function favItems(filter) {
    var out = [];
    IPTV.profiles.favs().forEach(function (id) {
      var it = IPTV.profiles.favItem(id); // aussi un favori ajouté dans une autre playlist
      if (!it || !IPTV.catalog.visible(it)) return;
      if (filter && it.kind !== filter) return;
      if (out.indexOf(it) < 0) out.push(it); // version et groupe d'une même chaîne : une seule fois
    });
    return out;
  }

  function makeScreen(name) {
    var def = DEFS[name];
    var active = null;

    function categoriesFor() {
      var list = [];
      if (def.kind === 'favs') {
        list.push({ id: null, name: t('browse.allFavs'), special: 'all' });
        list.push({ id: 'live', name: t('menu.live'), special: 'live' });
        list.push({ id: 'movie', name: t('menu.movies'), special: 'movie' });
        list.push({ id: 'series', name: t('menu.series'), special: 'series' });
        return list;
      }
      list.push({ id: null, name: t('browse.all'), special: 'all' });
      list.push({ id: '__favs', name: t('browse.favs'), special: 'favs' });
      IPTV.catalog.categories(def.kind).forEach(function (c) { list.push({ id: c.id, name: c.name, cat: c }); });
      return list;
    }

    function itemsFor(cat) {
      if (def.kind === 'favs') return favItems(cat.special === 'all' ? null : cat.special);
      if (cat.special === 'favs') return favItems(def.kind);
      return IPTV.catalog.items(def.kind, cat.id || undefined);
    }

    return {
      keepAlive: def.kind !== 'favs',
      render: function () {
        var kid = IPTV.kids.active();
        var size = kid && def.size === 'poster' ? 'kid' : def.size;
        var cats = categoriesFor();
        var catBox = el('div.br-cats', { 'data-scroll-y': '' });
        var grid = el('div.br-grid.br-' + size, { 'data-scroll-y': '' });
        var title = el('h1.br-title', { text: t(def.kind === 'favs' ? 'menu.favs' : (name === 'live' ? 'menu.live' : name === 'movies' ? 'menu.movies' : 'menu.series')) });
        var count = el('span.br-count');
        title.appendChild(count);
        var msg = el('div.br-empty', { text: t('browse.empty') });
        var root = el('div.browse.browse-' + name, {}, [
          title,
          el('div.br-body', {}, [catBox, el('div.br-main', {}, [grid, msg])]),
          ui.menu(null, name)
        ]);
        root._st = { cats: cats, sel: 0, items: [], rendered: 0, size: size };
        var st = root._st;
        var catBtns = [];

        function progText(card, item) {
          var np = IPTV.epg.now(item);
          var p = card.querySelector('.ch-prog');
          if (!p) return;
          p.textContent = np ? np.title : '';
        }

        function makeCard(item) {
          var o = { size: st.size, seriesStatus: ui.seriesStatus };
          var c = ui.poster(item, o);
          if (item.kind === 'live') {
            var box = c.querySelector('.poster-img');
            if (item.num) box.appendChild(el('div.ch-num', { text: String(item.num) }));
            c.appendChild(el('div.ch-prog'));
            progText(c, item);
          }
          return c;
        }

        function more() {
          var end = Math.min(st.items.length, st.rendered + PAGE);
          var frag = document.createDocumentFragment();
          for (; st.rendered < end; st.rendered++) frag.appendChild(makeCard(st.items[st.rendered]));
          grid.appendChild(frag);
        }

        function loadCat(idx) {
          st.sel = idx;
          var cat = st.cats[idx];
          st.items = itemsFor(cat);
          st.rendered = 0;
          grid.textContent = '';
          grid.scrollTop = 0;
          more();
          msg.style.display = st.items.length ? 'none' : '';
          count.textContent = st.items.length ? ' · ' + st.items.length : '';
          catBtns.forEach(function (b, i) { b.classList.toggle('sel', i === idx); });
        }

        function buildCats(keepId) {
          catBox.textContent = '';
          catBtns = [];
          st.cats = categoriesFor();
          var idx = 0;
          st.cats.forEach(function (c, i) {
            var b = el('button.br-cat', { 'data-focus': '', type: 'button', 'data-cat-idx': String(i) }, el('span', { text: c.name }));
            b.addEventListener('click', function () {
              var first = grid.querySelector('[data-focus]');
              if (first) nav.focus(first);
            });
            if (c.id === keepId) idx = i;
            catBtns.push(b);
            catBox.appendChild(b);
          });
          loadCat(idx);
          return idx;
        }
        buildCats(null);

        // Sélection d'une catégorie au focus (léger : 60 vignettes maximum)
        var catTimer = null;
        function onFocus(f) {
          if (!root.isConnected) { bus.off('nav:focus', onFocus); return; }
          if (f && f.classList && f.classList.contains('br-cat') && catBox.contains(f)) {
            clearTimeout(catTimer);
            var idx = parseInt(f.getAttribute('data-cat-idx'), 10);
            if (idx === st.sel) return;
            catTimer = setTimeout(function () { if (root.isConnected) loadCat(idx); }, 140);
            return;
          }
          if (f && grid.contains(f) && st.rendered < st.items.length) {
            var i = Array.prototype.indexOf.call(grid.children, f);
            var perRow = 5;
            if (i >= st.rendered - perRow * 3) more();
          }
        }
        bus.on('nav:focus', onFocus);

        grid.addEventListener('click', function (e) {
          var c = e.target.closest ? e.target.closest('[data-item-id]') : null;
          if (!c) return;
          ui.openItem(c._item, { list: st.items.filter(function (x) { return x.kind === 'live'; }) });
        });
        grid.addEventListener('longok', function (e) {
          var c = e.target.closest ? e.target.closest('[data-item-id]') : null;
          if (!c) return;
          ui.toggleFavorite(c._item, root);
          if (st.cats[st.sel].special === 'favs' || def.kind === 'favs') reload();
        });

        function reload() {
          // recharge la liste en conservant la sélection et si possible le focus
          var f = nav.current();
          var id = f && grid.contains(f) && f._item ? f._item.id : null;
          var idx = f && grid.contains(f) ? Array.prototype.indexOf.call(grid.children, f) : -1;
          var cid = st.cats[st.sel] ? st.cats[st.sel].id : null;
          buildCats(cid);
          if (idx >= 0) {
            while (st.rendered <= idx && st.rendered < st.items.length) more();
            var target = id ? grid.querySelector('[data-item-id="' + String(id).replace(/"/g, '\\"') + '"]') : null;
            if (!target) target = grid.children[Math.min(idx, grid.children.length - 1)];
            if (target) nav.focus(target); else { var cb = catBtns[st.sel]; if (cb) nav.focus(cb); }
          }
        }
        root._reload = reload;
        // Rendu par morceaux : étend la grille jusqu'à l'élément (restauration du focus)
        root._ensureItem = function (id) {
          for (var k = 0; k < st.items.length; k++) {
            if (st.items[k].id === id) {
              while (st.rendered <= k && st.rendered < st.items.length) more();
              return true;
            }
          }
          return false;
        };
        // Retour sur l'écran conservé : les favoris ont pu changer (fiche détail)
        function favSig() { return favItems(def.kind === 'favs' ? null : def.kind).map(function (x) { return x.id; }).join(','); }
        root._favSig = favSig;
        root._lastFav = favSig();

        function onEpg() {
          if (!root.isConnected) { bus.off('epg:updated', onEpg); return; }
          if (def.kind !== 'live' && def.kind !== 'favs') return;
          var cs = grid.querySelectorAll('.poster-channel');
          for (var i = 0; i < cs.length; i++) progText(cs[i], cs[i]._item);
        }
        bus.on('epg:updated', onEpg);

        var evTimer = null;
        function onChange() {
          if (!root.isConnected || IPTV.player.isOpen()) return;
          clearTimeout(evTimer);
          evTimer = setTimeout(function () { if (root.isConnected) ui.refreshBadges(root); }, 200);
        }
        root._evs = ['watch:changed', 'player:closed', 'newcontent:changed'];
        root._onChange = onChange;
        root._timer = function () { clearTimeout(catTimer); clearTimeout(evTimer); };
        return root;
      },

      onShow: function (root, params, returning) {
        active = root;
        if (returning && root._favSig) {
          var fs = root._favSig(), sp = root._st.cats[root._st.sel].special;
          if (fs !== root._lastFav && (def.kind === 'favs' || sp === 'favs')) root._reload();
          root._lastFav = fs;
        }
        root._evs.forEach(function (ev) { bus.on(ev, root._onChange); });
        var hints = [{ color: 'red', label: t('hint.fav') }];
        if (def.kind !== 'live') hints.push({ color: 'green', label: t('hint.seen') });
        if (def.kind !== 'favs') hints.push({ color: 'yellow', label: t('hint.cats') });
        ui.colorHints(hints);
      },

      onHide: function () {
        if (!active) return;
        var r = active;
        r._evs.forEach(function (ev) { bus.off(ev, r._onChange); });
        r._timer();
        active = null;
      },

      onKey: function (code) {
        var K = nav.KEYS;
        var cur = ui.current();
        if (!cur || !cur.el) return false;
        var root = cur.el, st = root._st, f = nav.current();
        var inGrid = f && f._item && root.contains(f) && !f.closest('.menu');
        if (code === K.RED && inGrid) {
          ui.toggleFav(f._item);
          if (def.kind === 'favs' || st.cats[st.sel].special === 'favs') root._reload(); else ui.refreshBadges(root);
          return true;
        }
        if (code === K.GREEN && inGrid && f._item.kind !== 'live') {
          ui.setSeen(f._item, !ui.isSeen(f._item)).then(function () { if (root.isConnected) ui.refreshBadges(root); });
          return true;
        }
        if (code === K.YELLOW && def.kind !== 'favs') {
          var cat = st.cats[st.sel];
          if (!cat || !cat.cat) { ui.toast(t('browse.manage')); return true; }
          manageCat(root, cat.cat);
          return true;
        }
        return false;
      },

      onBack: function () {
        var cur = ui.current();
        var f = nav.current();
        if (!cur || !f) return false;
        var root = cur.el;
        if (f.closest('.menu')) return false;
        if (f.closest('.br-grid')) {
          var b = root.querySelector('.br-cat.sel');
          if (b) { nav.focus(b); return true; }
        }
        var m = root.querySelector('.menu-item.active');
        if (m) { nav.focus(m); return true; }
        return false;
      }
    };

    function manageCat(root, cat) {
      ui.requireParent().then(function (ok) {
        if (!ok) return;
        var ordered = ui.catOrdered(def.kind).map(function (c) { return c.id; });
        var pos = ordered.indexOf(cat.id);
        var list = [
          { label: t('settings.hide'), sub: cat.name, value: 'hide' },
          { label: t('settings.moveUp'), value: 'up' },
          { label: t('settings.moveDown'), value: 'down' }
        ];
        if (pos <= 0) list.splice(1, 1);
        ui.popup({ title: cat.name, list: list }).then(function (v) {
          if (!v) return;
          if (v === 'hide') ui.catSetHidden(def.kind, cat.id, true);
          else ui.catMove(def.kind, cat.id, v === 'up' ? -1 : 1);
          if (root.isConnected && root._reload) {
            root._reload();
            var sel = root.querySelector('.br-cat.sel');
            if (sel) nav.focus(sel);
          }
        });
      });
    }
  }

  ['live', 'movies', 'series', 'favs'].forEach(function (n) { ui.screens[n] = makeScreen(n); });
})(window.IPTV);


/* ---- ui/screens/detail.js ---- */
(function (IPTV) {
  'use strict';
  var util = IPTV.util, el = util.el;
  var ui = IPTV.ui, nav = IPTV.nav, bus = IPTV.bus;
  function t(k, v) { return IPTV.i18n.t(k, v); }

  var CHECK_SVG = '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  var active = null;

  function urlCss(u) { return 'url("' + String(u).replace(/"/g, '%22') + '")'; }

  ui.screens.detail = {
    render: function (params) {
      params = params || {};
      var id = params.id || params.seriesId || (params.item && params.item.id);
      var item = IPTV.catalog.byId(id);
      if (!item) {
        var miss = el('div.detail', {}, el('div.dt-loading', { text: t('error.generic') }));
        miss._ctl = { refresh: function () {} };
        return miss;
      }
      var isSeries = item.kind === 'series';
      var info = null, flat = [], season = null;

      // ---------- squelette ----------
      var bg = el('div.dt-bg');
      var poster = el('div.dt-poster');
      var title = el('h1.dt-title');
      var meta = el('div.dt-meta');
      var plot = el('div.dt-plot');
      var credits = el('div.dt-credits');
      var actions = el('div.dt-actions');
      var tabs = el('div.dt-tabs', { 'data-scroll-x': '' });
      var eps = el('div.dt-eps', { 'data-scroll-y': '' });
      var root = el('div.detail' + (isSeries ? '.dt-series' : '.dt-movie'), {}, [
        bg, el('div.dt-shade'),
        el('div.dt-top', {}, [poster, el('div.dt-info', {}, [title, meta, plot, credits, actions])]),
        isSeries ? tabs : null,
        isSeries ? eps : null
      ]);

      var artUrl = null, artAsked = false, logoProbed = false, logoBad = false;
      function askArt(bad) {
        if (artAsked || !IPTV.artwork || (item.kind !== 'movie' && item.kind !== 'series')) return;
        artAsked = true;
        IPTV.artwork.request(item, function (u) {
          if (!u) return;
          artUrl = u;
          poster.style.backgroundImage = urlCss(u);
          poster.textContent = '';
        }, bad || undefined);
      }

      var plotNone = false, btnTrailer = null;
      function paintPlot() {
        plot.textContent = item.plot || (plotNone ? t('detail.noPlot') : '');
        plot.classList.toggle('empty', !item.plot && plotNone);
      }

      function loadDetails() {
        if (!IPTV.artwork || !IPTV.artwork.details) return;
        IPTV.artwork.details(item).then(function (res) {
          if (!root.isConnected) return;
          res = res || {};
          if (res.plot && !item.plot) item.plot = res.plot;
          plotNone = true;
          paintPlot();
          if (res.trailer && !btnTrailer) {
            btnTrailer = ui.button('▶ ' + t('btn.trailer'), { class: 'btn' }, function () { ui.playTrailer(res.trailer); });
            actions.insertBefore(btnTrailer, btnFav);
          }
        }, function () {
          if (!root.isConnected) return;
          plotNone = true;
          paintPlot();
        });
      }

      function fillInfo() {
        var img = item.backdrop || item.cover || item.logo;
        bg.style.backgroundImage = img ? urlCss(img) : 'none';
        var pu = (logoBad ? null : item.logo) || artUrl;
        if (!pu && !artAsked && IPTV.artwork) pu = artUrl = IPTV.artwork.cached(item);
        poster.style.backgroundImage = pu ? urlCss(pu) : 'none';
        poster.textContent = pu ? '' : item.name;
        if (!pu) askArt(null);
        else if (item.logo && !logoProbed) {
          logoProbed = true;
          var probe = new Image();
          probe.onerror = function () {
            logoBad = true;
            poster.style.backgroundImage = 'none';
            poster.textContent = item.name;
            askArt(item.logo);
          };
          probe.src = item.logo;
        }
        title.textContent = item.name || '';
        var m = [];
        if (item.year) m.push(item.year);
        if (item.rating) m.push('★ ' + item.rating);
        if (item.dur) m.push(Math.round(item.dur / 60) + ' min');
        if (item.genres && item.genres.length) m.push(item.genres.slice(0, 4).join(', '));
        meta.textContent = m.join('  ·  ');
        paintPlot();
        credits.textContent = '';
        if (item.director) credits.appendChild(el('div', { text: t('detail.director') + ' : ' + item.director }));
        if (item.cast && item.cast.length) credits.appendChild(el('div', { text: t('detail.cast') + ' : ' + item.cast.slice(0, 6).join(', ') }));
      }

      // ---------- boutons ----------
      var btnResume = null, btnPlay, btnFav, btnSeen;

      function play(startAt) {
        if (!isSeries) { IPTV.player.play(item, { resume: startAt }); return; }
        if (!flat.length) return;
        var ep = ui.nextEpisode(flat);
        IPTV.player.play(ep, { list: flat, seriesName: item.name, resume: startAt });
      }
      function playEp(ep) { IPTV.player.play(ep, { list: flat, seriesName: item.name }); }

      if (!isSeries) {
        btnResume = ui.button('', { class: 'btn primary' }, function () { play(IPTV.watch.resumePos(item.id)); });
        btnPlay = ui.button('', { class: 'btn' }, function () { play(0); });
        actions.appendChild(btnResume);
        actions.appendChild(btnPlay);
      } else {
        btnPlay = ui.button(t('detail.loading'), { class: 'btn primary' }, function () { play(); });
        actions.appendChild(btnPlay);
      }
      btnFav = ui.button('', { class: 'btn' }, function () { ui.toggleFav(item); refresh(); });
      btnSeen = ui.button('', { class: 'btn' }, function () {
        var seen = ui.isSeen(item);
        if (isSeries) { if (flat.length) IPTV.watch.markMany(flat, !seen); } else IPTV.watch.mark(item.id, !seen, seen ? null : { kind: 'movie', name: item.name });
        refresh();
      });
      actions.appendChild(btnFav);
      actions.appendChild(btnSeen);

      function curSeason() {
        if (!info) return null;
        for (var i = 0; i < info.seasons.length; i++) if (info.seasons[i].num === season) return info.seasons[i];
        return null;
      }
      function seasonAllSeen(s) {
        return s.episodes.every(function (e) { return IPTV.watch.status(e.id) === 'done'; });
      }
      function seasonLabel(s) { return t(seasonAllSeen(s) ? 'btn.seasonUnseen' : 'btn.seasonSeen', { n: s.num }); }
      function toggleSeason(s) {
        if (!s || !s.episodes.length) return;
        IPTV.watch.markMany(s.episodes, !seasonAllSeen(s));
        refresh();
        buildTabs();
        paintTabs();
      }
      var btnSeasonSeen = null;
      if (isSeries) {
        btnSeasonSeen = ui.button('', { class: 'btn' }, function () { toggleSeason(curSeason()); });
        btnSeasonSeen.style.display = 'none';
        actions.appendChild(btnSeasonSeen);
      }

      function paintSeasonBtn() {
        if (!btnSeasonSeen) return;
        var cur = curSeason();
        if (!cur || !info || info.seasons.length < 2) { btnSeasonSeen.style.display = 'none'; return; }
        btnSeasonSeen.style.display = '';
        btnSeasonSeen.textContent = seasonLabel(cur);
      }

      function paintButtons() {
        paintSeasonBtn();
        btnFav.textContent = t(IPTV.profiles.isFav(item.id) ? 'btn.unfav' : 'btn.fav');
        btnSeen.textContent = t(ui.isSeen(item) ? 'btn.markUnseen' : 'btn.markSeen');
        if (!isSeries) {
          var pos = IPTV.watch.resumePos(item.id);
          if (pos > 0) {
            btnResume.style.display = '';
            btnResume.textContent = t('btn.resume', { time: util.fmtTime(pos) });
            btnPlay.textContent = t('btn.restart');
            btnPlay.classList.remove('primary');
          } else {
            btnResume.style.display = 'none';
            btnPlay.textContent = t('btn.play');
            btnPlay.classList.add('primary');
          }
        } else if (flat.length) {
          var ep = ui.nextEpisode(flat);
          var started = IPTV.watch.status(ep.id) === 'progress';
          var anyDone = flat.some(function (e) { return IPTV.watch.status(e.id) !== 'none'; });
          btnPlay.textContent = t(started || anyDone ? 'detail.resumeEp' : 'detail.playEp', { code: ui.epCode(ep) });
        }
      }

      // ---------- épisodes ----------
      function updateEp(row) {
        var ep = row._ep;
        var st = IPTV.watch.status(ep.id);
        var state = row.querySelector('.ep-state');
        state.textContent = '';
        row.classList.toggle('done', st === 'done');
        if (st === 'done') state.appendChild(el('span.ep-check', { html: CHECK_SVG }));
        else if (st === 'progress') state.appendChild(el('span.ep-corner'));
        if (IPTV.newcontent.isNewEpisode(ep.id)) state.appendChild(el('span.ep-new', { text: t('badge.newEpisode') }));
        var bar = row.querySelector('.ep-bar');
        bar.textContent = '';
        if (st === 'progress') {
          var w = IPTV.watch.get(ep.id), d = (w && w.dur) || ep.dur || 0;
          if (w && d > 0) bar.appendChild(el('div.ep-fill', { style: { width: Math.min(100, w.pos / d * 100) + '%' } }));
        }
      }

      function renderEpisodes() {
        eps.textContent = '';
        eps.scrollTop = 0;
        var cur = null, i;
        if (info) for (i = 0; i < info.seasons.length; i++) if (info.seasons[i].num === season) cur = info.seasons[i];
        if (!cur || !cur.episodes.length) { eps.appendChild(el('div.dt-loading', { text: t('detail.noEpisodes') })); return; }
        var rows = {};
        cur.episodes.forEach(function (ep) {
          // Image de l'épisode : celle du serveur si elle lui est propre (sinon c'est l'affiche de la série), puis TMDB
          var own = ep.logo && ep.logo !== item.logo && ep.logo !== item.poster ? ep.logo : '';
          var shot = el('div.ep-shot', {}, [el('div.ep-num', { text: String(ep.episode) })]);
          var plotEl = el('div.ep-plot', { text: ep.plot || '' });
          var row = el('button.ep', { 'data-focus': '', type: 'button', 'data-ep-id': ep.id }, [
            shot,
            el('div.ep-body', {}, [
              el('div.ep-name', { text: ep.name && !/^S\d+E\d+$/i.test(ep.name) ? ep.name : t('episode.n', { n: ep.episode }) }),
              ep.dur ? el('div.ep-sub', { text: Math.round(ep.dur / 60) + ' min' }) : null,
              plotEl
            ]),
            el('div.ep-state'),
            el('div.ep-bar')
          ]);
          row._shot = shot; row._plot = plotEl;
          setShot(row, own);
          rows[ep.episode] = row;
          row._ep = ep;
          row.addEventListener('click', function () { playEp(ep); });
          row.addEventListener('longok', function () {
            var seen = IPTV.watch.status(ep.id) === 'done';
            ui.popup({ title: ui.epCode(ep), list: [{ label: t('btn.play'), value: 'p' }, { label: t(seen ? 'btn.markUnseen' : 'btn.markSeen'), value: 's' }] }).then(function (v) {
              if (v === 'p') playEp(ep);
              else if (v === 's') { ui.setSeen(ep, !seen); refresh(); }
            });
          });
          updateEp(row);
          eps.appendChild(row);
        });
        // Résumés et images manquants : TMDB (si clé), pour cette saison seulement
        var forSeason = season;
        if (IPTV.artwork && IPTV.artwork.hasTmdb()) IPTV.artwork.season(item, season).then(function (m) {
          if (season !== forSeason || !root.isConnected) return;
          Object.keys(m).forEach(function (n) {
            var row = rows[n];
            if (!row) return;
            if (!row._plot.textContent && m[n].plot) row._plot.textContent = m[n].plot;
            if (!row._hasShot && m[n].img) setShot(row, m[n].img);
          });
        });
      }

      // Vignette d'épisode ; sans image : l'affiche de la série en fond flouté
      function setShot(row, url) {
        var u = url || item.backdrop || item.cover || item.logo || '';
        row._hasShot = !!url;
        row._shot.classList.toggle('fallback', !url);
        row._shot.style.backgroundImage = u ? urlCss(u) : 'none';
        if (url) {
          // Image cassée : retour à l'affiche floutée
          var probe = new Image();
          probe.onerror = function () { if (row._shot.style.backgroundImage === urlCss(url)) setShot(row, ''); };
          probe.src = url;
        }
      }

      function paintTabs() {
        Array.prototype.forEach.call(tabs.children, function (b) {
          b.classList.toggle('sel', b._num === season);
        });
      }

      function selectSeason(n) {
        if (n === season) return;
        season = n;
        paintTabs();
        renderEpisodes();
        paintSeasonBtn();
      }

      function buildTabs() {
        tabs.textContent = '';
        info.seasons.forEach(function (s) {
          var rb = IPTV.newcontent.seasonRibbon(item.id, s.num);
          var b = el('button.dt-tab', { 'data-focus': '', type: 'button' }, [
            el('span', { text: t('season.n', { n: s.num }) }),
            rb === 'season' ? el('span.dt-tab-new', { text: t('badge.newSeason') }) : null
          ]);
          b._num = s.num;
          b.addEventListener('click', function () { selectSeason(s.num); var f = eps.querySelector('[data-focus]'); if (f) nav.focus(f); });
          b.addEventListener('longok', function () {
            if (!s.episodes.length) return;
            var label = seasonLabel(s);
            ui.popup({ title: t('season.n', { n: s.num }), list: [{ label: label, value: 's' }] }).then(function (v) {
              if (v !== 's') return;
              toggleSeason(s);
              var nb = null;
              Array.prototype.forEach.call(tabs.children, function (x) { if (x._num === s.num) nb = x; });
              if (nb) nav.focus(nb);
            });
          });
          tabs.appendChild(b);
        });
      }

      // Badges « nouvelle saison » des onglets, mis à jour sans reconstruire (le focus reste en place)
      function paintTabBadges() {
        Array.prototype.forEach.call(tabs.children, function (b) {
          var on = IPTV.newcontent.seasonRibbon(item.id, b._num) === 'season', badge = b.querySelector('.dt-tab-new');
          if (on && !badge) b.appendChild(el('span.dt-tab-new', { text: t('badge.newSeason') }));
          else if (!on && badge) badge.remove();
        });
      }

      function refresh() {
        if (!root.isConnected) return;
        paintButtons();
        if (info) paintTabBadges();
        var rows = eps.querySelectorAll('.ep');
        for (var i = 0; i < rows.length; i++) updateEp(rows[i]);
        if (IPTV.player.isOpen()) return;
        var f = nav.current();
        if (f && (!f.isConnected || !root.contains(f) || f.offsetParent === null)) nav.focusFirst(root);
      }

      // ---------- chargement ----------
      fillInfo();
      paintButtons();
      loadDetails();
      if (isSeries) {
        ui.seriesInfo(item.id).then(function (inf) {
          if (!root.isConnected) return;
          info = inf;
          flat = ui.flatEpisodes(inf);
          fillInfo();
          // saison initiale : demandée, sinon celle de l'épisode à reprendre
          var ep = flat.length ? ui.nextEpisode(flat) : null;
          var want = params.season !== undefined && params.season !== null ? params.season : (ep ? ep.season : null);
          if (want === null && inf.seasons.length) want = inf.seasons[0].num;
          buildTabs();
          season = null;
          selectSeason(want);
          paintButtons();
          if (params.autoplay && flat.length) {
            var target = null, i;
            if (params.episodeId) for (i = 0; i < flat.length; i++) if (flat[i].id === params.episodeId) target = flat[i];
            if (!target) for (i = 0; i < flat.length; i++) if (flat[i].season === want) { target = flat[i]; break; }
            params.autoplay = false;
            if (target) playEp(target);
          } else if (params.episodeId) {
            var row = eps.querySelector('[data-ep-id="' + String(params.episodeId).replace(/"/g, '\\"') + '"]');
            if (row) nav.focus(row);
          }
        }, function () {
          if (!root.isConnected) return;
          btnPlay.textContent = t('error.generic');
          eps.appendChild(el('div.dt-loading', { text: t('detail.noEpisodes') }));
        });
      } else {
        IPTV.catalog.vodInfo(item.id).then(function (it) {
          if (!root.isConnected) return;
          item = it || item;
          fillInfo();
        });
        if (params.autoplay) setTimeout(function () { if (root.isConnected) { params.autoplay = false; play(); } }, 0);
      }

      // changement de saison au focus d'un onglet
      var tabTimer = null;
      function onFocus(f) {
        if (!root.isConnected) { bus.off('nav:focus', onFocus); return; }
        if (f && f._num !== undefined && tabs.contains(f)) {
          clearTimeout(tabTimer);
          tabTimer = setTimeout(function () { selectSeason(f._num); }, 90);
        }
      }
      bus.on('nav:focus', onFocus);

      root._ctl = { refresh: refresh };
      root._btnFav = btnFav;
      root._btnSeen = btnSeen;
      return root;
    },

    onShow: function (root) {
      active = root;
      root._h = function () { if (root._ctl) root._ctl.refresh(); };
      bus.on('player:closed', root._h);
      bus.on('watch:changed', root._h);
      bus.on('favs:changed', root._h);
      bus.on('newcontent:changed', root._h);
      ui.colorHints([{ color: 'red', label: t('hint.fav') }, { color: 'green', label: t('hint.seen') }]);
    },

    onHide: function () {
      var r = active;
      active = null;
      if (!r || !r._h) return;
      bus.off('player:closed', r._h);
      bus.off('watch:changed', r._h);
      bus.off('favs:changed', r._h);
      bus.off('newcontent:changed', r._h);
    },

    onKey: function (code) {
      var K = nav.KEYS;
      if (code !== K.RED && code !== K.GREEN) return false;
      var b = active ? (code === K.RED ? active._btnFav : active._btnSeen) : null;
      if (b) b.click();
      return true;
    }
  };
})(window.IPTV);


/* ---- ui/screens/guide.js ---- */
(function (IPTV) {
  'use strict';
  var util = IPTV.util, el = util.el;
  var ui = IPTV.ui, nav = IPTV.nav, bus = IPTV.bus;
  function t(k, v) { return IPTV.i18n.t(k, v); }

  var PX = 8;            // px par minute
  var ROW_H = 84;
  var VIS = 10;          // chaînes visibles
  var VIEW_W = 1460;     // largeur de la zone programmes
  var MIN = 60000;
  var HALF = 30 * MIN;

  var active = null;

  ui.screens.guide = {
    keepAlive: false,

    render: function () {
      var now0 = Date.now();
      var T0 = Math.floor((now0 - 60 * MIN) / HALF) * HALF;
      var T1 = now0 + 23 * 60 * MIN;
      var totalW = Math.ceil((T1 - T0) / MIN * PX);

      var st = {
        catId: null, channels: [], row: 0, time: now0, top: 0, scrollX: 0,
        rows: {}, selEl: null, T0: T0, T1: T1
      };
      var segCache = {};

      // ---------- DOM ----------
      var catLabel = el('span.g-cat');
      var clock = el('span.g-clock');
      var infoTitle = el('div.g-info-title');
      var infoTime = el('div.g-info-time');
      var infoDesc = el('div.g-info-desc');
      var head = el('div.g-head', {}, [
        el('div.g-head-l', {}, [el('h1.g-title', { text: t('guide.title') }), catLabel, clock]),
        el('div.g-info', {}, [infoTitle, infoTime, infoDesc])
      ]);
      var timeIn = el('div.g-time-in', { style: { width: totalW + 'px' } });
      var i, tk;
      for (tk = T0, i = 0; tk < T1; tk += HALF, i++) {
        timeIn.appendChild(el('div.g-tick', { style: { left: (i * 30 * PX) + 'px' }, text: util.fmtClock(tk) }));
      }
      var timeBox = el('div.g-time', {}, timeIn);
      var chsIn = el('div.g-chs-in');
      var chsBox = el('div.g-chs', {}, chsIn);
      var nowLine = el('div.g-now');
      var rowsIn = el('div.g-rows', { style: { width: totalW + 'px' } }, nowLine);
      var bodyBox = el('div.g-body', {}, rowsIn);
      var empty = el('div.g-empty', { text: t('guide.noChannels') });
      var root = el('div.guide', {}, [head, timeBox, chsBox, bodyBox, empty]);

      // ---------- données ----------
      function segments(ch) {
        var c = segCache[ch.id];
        if (c) return c;
        var progs = IPTV.epg.range(ch, T0, T1).slice().sort(function (a, b) { return a.start - b.start; });
        var out = [], cursor = T0;
        progs.forEach(function (p) {
          var s = Math.max(p.start, T0, cursor), e = Math.min(p.stop, T1);
          if (e <= s) return;
          if (s > cursor) out.push({ start: cursor, stop: s, none: true });
          out.push({ start: s, stop: e, prog: p });
          cursor = e;
        });
        if (cursor < T1) out.push({ start: cursor, stop: T1, none: true });
        segCache[ch.id] = out;
        return out;
      }
      function segIndexAt(segs, time) {
        for (var k = 0; k < segs.length; k++) if (segs[k].start <= time && segs[k].stop > time) return k;
        return segs.length - 1;
      }
      function px(ms) { return (ms - T0) / MIN * PX; }

      function setChannels() {
        st.channels = IPTV.catalog.items('live', st.catId || undefined);
        empty.style.display = st.channels.length ? 'none' : '';
        var cats = IPTV.catalog.categories('live'), name = t('guide.allCats');
        cats.forEach(function (c) { if (c.id === st.catId) name = c.name; });
        catLabel.textContent = name;
      }

      // ---------- rendu ----------
      function renderRows() {
        var first = Math.max(0, st.top - 2), last = Math.min(st.channels.length, st.top + VIS + 3);
        // retire le nœud « maintenant » avant de vider
        rowsIn.textContent = '';
        chsIn.textContent = '';
        st.rows = {};
        st.selEl = null;
        var now = Date.now(), r;
        for (r = first; r < last; r++) {
          var ch = st.channels[r];
          var cell = el('div.g-ch' + (IPTV.profiles.isFav(ch.id) ? '.fav' : ''), { style: { top: (r * ROW_H) + 'px' } }, [
            el('div.g-ch-logo', {}, ch.logo ? el('img', { src: ch.logo, alt: '', onerror: function () { this.style.display = 'none'; } }) : null),
            el('div.g-ch-num', { text: String(ch.num || '') }),
            el('div.g-ch-name', { text: ch.name })
          ]);
          chsIn.appendChild(cell);
          var rowEl = el('div.g-row', { style: { top: (r * ROW_H) + 'px', width: totalW + 'px' } });
          var segs = segments(ch), els = [];
          segs.forEach(function (sg) {
            var cls = 'g-blk' + (sg.none ? '.none' : '') + (sg.start <= now && sg.stop > now ? '.live' : '') + (sg.stop <= now ? '.past' : '');
            var b = el('div.' + cls.replace(/^\./, ''), { style: { left: px(sg.start) + 'px', width: Math.max(4, px(sg.stop) - px(sg.start) - 4) + 'px' } });
            if (!sg.none) {
              b.appendChild(el('div.g-blk-t', { text: sg.prog.title }));
              b.appendChild(el('div.g-blk-s', { text: util.fmtClock(sg.prog.start) + ' – ' + util.fmtClock(sg.prog.stop) }));
            } else if (segs.length === 1) {
              b.appendChild(el('div.g-blk-t', { text: t('player.noEpg') }));
            }
            rowEl.appendChild(b);
            els.push(b);
          });
          rowsIn.appendChild(rowEl);
          st.rows[r] = { segs: segs, els: els };
        }
        rowsIn.appendChild(nowLine);
        nowLine.style.height = (st.channels.length * ROW_H) + 'px';
        placeNow();
        applyTransform();
        select();
      }

      function applyTransform() {
        var y = -st.top * ROW_H;
        rowsIn.style.transform = 'translate(' + (-st.scrollX) + 'px,' + y + 'px)';
        timeIn.style.transform = 'translateX(' + (-st.scrollX) + 'px)';
        chsIn.style.transform = 'translateY(' + y + 'px)';
      }

      function placeNow() {
        nowLine.style.left = px(Date.now()) + 'px';
        clock.textContent = util.fmtClock(Date.now());
      }

      function select() {
        var rd = st.rows[st.row];
        if (st.selEl) st.selEl.classList.remove('sel');
        st.selEl = null;
        if (!rd) return;
        var k = segIndexAt(rd.segs, st.time);
        st.selEl = rd.els[k];
        if (st.selEl) st.selEl.classList.add('sel');
        var sg = rd.segs[k];
        if (sg) {
          var ch = st.channels[st.row];
          if (sg.none) { infoTitle.textContent = ch.name; infoTime.textContent = t('player.noEpg'); infoDesc.textContent = ''; }
          else {
            infoTitle.textContent = sg.prog.title;
            infoTime.textContent = ch.name + '  ·  ' + util.fmtClock(sg.prog.start) + ' – ' + util.fmtClock(sg.prog.stop);
            infoDesc.textContent = sg.prog.desc || '';
          }
        }
      }

      function ensureVisible(sg) {
        var x0 = px(sg.start), x1 = px(sg.stop);
        if (x1 - x0 > VIEW_W) { st.scrollX = x0; }
        else if (x0 < st.scrollX) st.scrollX = x0;
        else if (x1 > st.scrollX + VIEW_W) st.scrollX = x1 - VIEW_W;
        st.scrollX = Math.max(0, Math.min(totalW - VIEW_W, st.scrollX));
      }

      function moveRow(delta) {
        if (!st.channels.length) return;
        var r = Math.max(0, Math.min(st.channels.length - 1, st.row + delta));
        if (r === st.row) return;
        st.row = r;
        var top = st.top;
        if (r < top) top = r; else if (r > top + VIS - 1) top = r - VIS + 1;
        top = Math.max(0, Math.min(Math.max(0, st.channels.length - VIS), top));
        if (top !== st.top || !st.rows[r]) { st.top = top; renderRows(); } else select();
      }

      function moveCol(delta) {
        var rd = st.rows[st.row];
        if (!rd) return;
        var k = segIndexAt(rd.segs, st.time) + delta;
        if (k < 0 || k >= rd.segs.length) return;
        var sg = rd.segs[k];
        st.time = sg.start;
        ensureVisible(sg);
        applyTransform();
        select();
      }

      function chooseCategory() {
        var cats = IPTV.catalog.categories('live');
        var list = [{ label: t('guide.allCats'), value: '__all' }];
        cats.forEach(function (c) { list.push({ label: c.name, value: c.id }); });
        ui.popup({ title: t('guide.filter'), list: list }).then(function (v) {
          if (v === null || v === undefined || !root.isConnected) return;
          st.catId = v === '__all' ? null : v;
          st.row = 0; st.top = 0;
          setChannels();
          renderRows();
        });
      }

      function activate() {
        var rd = st.rows[st.row];
        if (!rd) return;
        var ch = st.channels[st.row];
        var sg = rd.segs[segIndexAt(rd.segs, st.time)];
        var now = Date.now();
        if (!sg || sg.none || (sg.start <= now && sg.stop > now)) {
          IPTV.player.play(ch, { list: st.channels });
          return;
        }
        var p = sg.prog;
        ui.popup({
          title: p.title,
          body: ch.name + '  ·  ' + util.fmtClock(p.start) + ' – ' + util.fmtClock(p.stop) + (p.desc ? '\n\n' + p.desc : ''),
          buttons: [{ label: t('btn.watchChannel'), value: 'watch', primary: true }, { label: t('btn.close'), value: null }]
        }).then(function (v) { if (v === 'watch') IPTV.player.play(ch, { list: st.channels }); });
      }

      root._key = function (code) {
        var K = nav.KEYS;
        switch (code) {
          // Haut sur la première chaîne : choix de la catégorie (télécommandes sans touche JAUNE)
          case K.UP: if (st.row === 0) chooseCategory(); else moveRow(-1); return true;
          case K.DOWN: moveRow(1); return true;
          case K.LEFT: moveCol(-1); return true;
          case K.RIGHT: moveCol(1); return true;
          case K.CH_UP: moveRow(-VIS); return true;
          case K.CH_DOWN: moveRow(VIS); return true;
          case K.ENTER: activate(); return true;
          case K.YELLOW: chooseCategory(); return true;
          case K.RED:
            if (st.channels[st.row]) { ui.toggleFav(st.channels[st.row]); renderRows(); }
            return true;
          default: return false;
        }
      };

      // ---------- init ----------
      setChannels();
      var last = IPTV.catalog.byId(IPTV.watch.lastChannel());
      for (i = 0; i < st.channels.length; i++) if (st.channels[i] === last) { st.row = i; break; }
      st.top = Math.max(0, Math.min(Math.max(0, st.channels.length - VIS), st.row - 2));
      st.scrollX = Math.max(0, px(now0 - 30 * MIN));
      renderRows();

      var timer = null;
      root._on = function () {
        timer = setInterval(placeNow, 30000);
        root._epg = function () { if (!root.isConnected) return; segCache = {}; renderRows(); };
        bus.on('epg:updated', root._epg);
      };
      root._off = function () {
        clearInterval(timer);
        bus.off('epg:updated', root._epg);
      };
      return root;
    },

    onShow: function (root) {
      active = root;
      root._on();
      ui.colorHints([{ color: 'yellow', label: t('hint.filter') }, { color: 'red', label: t('hint.fav') }]);
    },

    onHide: function () {
      if (active && active._off) active._off();
      active = null;
    },

    onKey: function (code) {
      return active && active._key ? active._key(code) : false;
    },

    onBack: function () {
      if (!ui.back()) ui.show('home', {}, { replace: true });
      return true;
    }
  };
})(window.IPTV);


/* ---- ui/screens/search.js ---- */
(function (IPTV) {
  'use strict';
  var util = IPTV.util, el = util.el;
  var ui = IPTV.ui, nav = IPTV.nav;
  function t(k, v) { return IPTV.i18n.t(k, v); }

  var KEYS = 'abcdefghijklmnopqrstuvwxyz0123456789\''.split('');
  var active = null;

  ui.screens.search = {
    render: function () {
      var q = '';
      var field = el('div.sr-field');
      var keys = el('div.sr-keys');
      var results = el('div.sr-results', { 'data-scroll-y': '' });
      var msg = el('div.sr-msg', { text: t('search.hint') });
      var root = el('div.search', {}, [
        el('div.sr-left', {}, [el('h1.sr-title', { text: t('search.title') }), field, keys]),
        el('div.sr-right', {}, [msg, results]),
        ui.menu(null, 'search')
      ]);

      function paint() {
        field.textContent = '';
        if (q) field.appendChild(document.createTextNode(q)); else field.appendChild(el('span.sr-ph', { text: t('search.placeholder') }));
        field.appendChild(el('span.kb-caret'));
      }

      function playOrInfo(ch, prog, list) {
        var now = Date.now();
        if (prog.start <= now && prog.stop > now) { IPTV.player.play(ch, { list: list }); return; }
        ui.popup({
          title: prog.title,
          body: ch.name + '  ·  ' + util.fmtClock(prog.start) + ' – ' + util.fmtClock(prog.stop) + (prog.desc ? '\n\n' + prog.desc : ''),
          buttons: [{ label: t('btn.watchChannel'), value: 'w', primary: true }, { label: t('btn.close'), value: null }]
        }).then(function (v) { if (v === 'w') IPTV.player.play(ch, { list: list }); });
      }

      function run() {
        if (!root.isConnected) return;
        results.textContent = '';
        if (q.length < 2) { msg.textContent = t('search.hint'); msg.style.display = ''; return; }
        var res = IPTV.catalog.search(q);
        var kid = IPTV.kids.active();
        var any = false;
        function add(key, items, extra) {
          if (!items.length) return;
          any = true;
          var o = { size: extra && extra.size ? extra.size : (kid ? 'kid' : 'poster'), seriesStatus: ui.seriesStatus };
          o.onSelect = extra && extra.onSelect ? extra.onSelect : function (it) { ui.openItem(it, { list: res.live }); };
          o.onLongOk = function (it) { if (!it._prog) ui.toggleFavorite(it, root); };
          results.appendChild(ui.row(t(key) + ' (' + items.length + ')', items, o));
        }
        add('search.channels', res.live, { size: 'channel' });
        add('search.movies', res.movies);
        add('search.series', res.series);
        var progs = res.programs.map(function (x) {
          return Object.assign({}, x.channel, {
            id: 'prog:' + x.channel.id + ':' + x.prog.start,
            name: util.fmtClock(x.prog.start) + ' ' + x.prog.title,
            _prog: x.prog, _ch: x.channel
          });
        });
        add('search.programs', progs, {
          size: 'channel',
          onSelect: function (it) { playOrInfo(it._ch, it._prog, res.live); }
        });
        msg.textContent = t('search.none');
        msg.style.display = any ? 'none' : '';
      }
      var schedule = util.debounce(run, 300);

      function setQ(v) { q = v; paint(); schedule(); }
      function addCh(c) { setQ(q + c); }
      function del() { setQ(q.slice(0, -1)); }

      KEYS.forEach(function (k) {
        var b = ui.button(k, { class: 'btn sr-key' }, function () { addCh(k); });
        if (k === 'a') b.setAttribute('data-autofocus', '');
        keys.appendChild(b);
      });
      keys.appendChild(ui.button(t('kb.space'), { class: 'btn sr-key sr-wide' }, function () { if (q && q[q.length - 1] !== ' ') addCh(' '); }));
      keys.appendChild(ui.button(t('kb.delete'), { class: 'btn sr-key sr-wide' }, del));
      keys.appendChild(ui.button('✕', { class: 'btn sr-key sr-wide' }, function () { setQ(''); }));

      root._add = addCh; root._del = del; root._run = run;
      paint();
      return root;
    },

    onShow: function (root) {
      active = root;
      ui.colorHints(null);
    },
    onHide: function () { active = null; },

    onKey: function (code, e) {
      if (!active) return false;
      var f = nav.current();
      var inKeys = f && active.contains(f) && !f.closest('.sr-results') && !f.closest('.menu');
      if (!inKeys && f && f.closest('.sr-results')) {
        // Dans les résultats : on ne capture que la saisie physique
        if (!(e && e.key && e.key.length === 1 && /[a-z0-9]/i.test(e.key))) return false;
      }
      if (e && e.keyCode === 8) { active._del(); return true; }
      if (e && e.key && e.key.length === 1 && /[a-z0-9' ]/i.test(e.key) && !e.ctrlKey) {
        if (code >= 48 && code <= 57 || /[a-z' ]/i.test(e.key)) { active._add(e.key.toLowerCase()); return true; }
      }
      if (code >= 48 && code <= 57 && !(f && f.closest('.menu'))) { active._add(String.fromCharCode(code)); return true; }
      return false;
    },

    onBack: function () {
      var f = nav.current(), cur = ui.current();
      if (!f || !cur) return false;
      var root = cur.el;
      if (f.closest('.menu')) return false;
      if (f.closest('.sr-results')) {
        var k = root.querySelector('.sr-key');
        if (k) { nav.focus(k); return true; }
      }
      var m = root.querySelector('.menu-item.active');
      if (m) { nav.focus(m); return true; }
      return false;
    }
  };
})(window.IPTV);


/* ---- ui/screens/likes.js ---- */
(function (IPTV) {
  'use strict';
  var el = IPTV.util.el;
  var ui = IPTV.ui;
  function t(k, v) { return IPTV.i18n.t(k, v); }

  // Écran « Mes goûts » : sélection multiple (sans limite) de styles
  // params : { profileId, onDone }
  ui.screens.likes = {
    render: function (params) {
      params = params || {};
      var sel = {};
      IPTV.profiles.likes(params.profileId).forEach(function (id) { sel[id] = true; });

      var count = el('div.lk-count');
      var grid = el('div.lk-grid', { 'data-scroll-y': '' });

      function paintCount() {
        var n = Object.keys(sel).filter(function (k) { return sel[k]; }).length;
        count.textContent = n ? t('likes.count', { n: n }) : t('likes.none');
      }

      IPTV.genres.list().forEach(function (g) {
        var chip = el('button.lk-chip', { 'data-focus': '', type: 'button' }, [
          el('span.lk-tick', { text: '✓' }),
          el('span.lk-label', { text: g.label })
        ]);
        chip.classList.toggle('on', !!sel[g.id]);
        chip.addEventListener('click', function () {
          sel[g.id] = !sel[g.id];
          chip.classList.toggle('on', !!sel[g.id]);
          paintCount();
        });
        grid.appendChild(chip);
      });

      function finish() {
        if (params.onDone) params.onDone(); else ui.back();
      }

      var saveBtn = ui.button(t('likes.save'), { class: 'btn primary' }, function () {
        var ids = Object.keys(sel).filter(function (k) { return sel[k]; });
        IPTV.profiles.setLikes(params.profileId, ids);
        ui.toast(t('settings.saved'));
        finish();
      });

      var root = el('div.lk-screen', {}, [
        el('h1.lk-title', { text: t('likes.title') }),
        el('div.lk-hint', { text: t('likes.hint') }),
        count,
        grid,
        el('div.lk-buttons', {}, saveBtn)
      ]);
      paintCount();
      return root;
    },

    // Retour = annuler sans enregistrer
    onBack: function () {
      var cur = ui.current();
      var p = cur && cur.params;
      if (p && p.onDone) p.onDone(); else ui.back();
      return true;
    }
  };
})(window.IPTV);


/* ---- ui/screens/settings.js ---- */
(function (IPTV) {
  'use strict';
  var util = IPTV.util, el = util.el;
  var ui = IPTV.ui, nav = IPTV.nav, bus = IPTV.bus;
  function t(k, v) { return IPTV.i18n.t(k, v); }

  var SECTIONS = [
    { id: 'version', label: 'settings.update' },
    { id: 'sources', label: 'settings.sources' },
    { id: 'tmdb', label: 'settings.tmdb' },
    { id: 'categories', label: 'settings.categories' },
    { id: 'likes', label: 'likes.title' },
    { id: 'live', label: 'settings.liveChannels' },
    { id: 'kids', label: 'settings.kids' },
    { id: 'pin', label: 'settings.pin' },
    { id: 'refresh', label: 'settings.refresh' },
    { id: 'backup', label: 'settings.backup' },
    { id: 'sync', label: 'sync.title' },
    { id: 'season', label: 'xmas.section' },
    { id: 'profile', label: 'settings.switchProfile' }
  ];
  var KIND_LABEL = { live: 'settings.live', movie: 'settings.movies', series: 'settings.series' };
  var active = null;

  function hostOf(u) {
    try { return new URL(u).host; } catch (e) { return String(u || '').replace(/^https?:\/\//, '').split(/[\/?]/)[0]; }
  }
  function errMsg(e) { return (e && e.message) || String(e); }

  ui.screens.settings = {
    keepAlive: true,

    render: function () {
      var st = { sec: 'version', kind: 'live', kidSel: null, multi: false, checked: {} };
      // Colonne : depuis le panneau, haut/bas restent dans le panneau ; on revient aux rubriques par Gauche
      // 11 rubriques dépassent la hauteur de l'écran : la colonne défile avec le focus
      var secBox = el('div.st-secs', { 'data-nav-column': '', 'data-scroll-y': '' });
      var panel = el('div.st-panel', { 'data-scroll-y': '' });
      var root = el('div.settings', {}, [
        el('h1.st-title', { text: t('settings.title') }),
        el('div.st-body', {}, [secBox, panel])
      ]);
      var secBtns = {};

      // ---------- utilitaires ----------
      function panelFocusables() { return Array.prototype.slice.call(panel.querySelectorAll('[data-focus]')); }

      function rerender(focusKey) {
        var f = nav.current();
        var idx = f && panel.contains(f) ? panelFocusables().indexOf(f) : -1;
        var keep = f && panel.contains(f) ? f.getAttribute('data-key') : null;
        var sc = panel.scrollTop;
        renderSection();
        panel.scrollTop = sc;
        if (idx < 0 && !focusKey) return;
        var list = panelFocusables(), target = null, k = focusKey || keep;
        if (k) list.forEach(function (b) { if (b.getAttribute('data-key') === k) target = b; });
        if (!target) target = list[Math.min(idx < 0 ? 0 : idx, list.length - 1)];
        if (target) nav.focus(target);
      }

      function btn(label, cls, fn, key) {
        var b = ui.button(label, { class: 'btn ' + (cls || ''), 'data-key': key || null }, fn);
        return b;
      }
      function head(text) { return el('h2.st-h', { text: text }); }
      function note(text) { return el('p.st-note', { text: text }); }
      // Mode d'emploi pas à pas affiché en bas d'une rubrique
      function tuto(titleKey, keys) {
        panel.appendChild(head(t(titleKey)));
        // Chaque étape est focalisable : la télécommande descend étape par étape et le panneau défile avec le focus
        keys.forEach(function (k, i) {
          panel.appendChild(el('p.st-note.st-step', { 'data-focus': '', text: (i + 1) + '. ' + t(k) }));
        });
      }

      function reloadCatalog() {
        var ld = ui.loading(t('source.loading'));
        return IPTV.catalog.load({ force: true }).then(function () { ld.close(); }, function (e) {
          ld.close();
          ui.toast(t('source.error', { msg: errMsg(e) }), 6000);
        });
      }

      // ---------- sections ----------
      var R = {};

      R.version = function () {
        panel.appendChild(head(t('app.name')));
        panel.appendChild(el('p.st-big', { text: t('settings.version', { version: IPTV.VERSION || '' }) }));
        var b = btn(t('update.check'), 'primary', function () {
          if (!window.SHELL || !SHELL.checkUpdate) { ui.toast(t('update.none', { version: IPTV.VERSION || '' })); return; }
          b.textContent = t('settings.updating');
          SHELL.checkUpdate().then(function (r) {
            b.textContent = t('update.check');
            if (r && r.updated) ui.toast(t('update.found', { version: r.version }), 5000);
            else ui.toast(t('update.none', { version: (r && r.version) || IPTV.VERSION || '' }));
          }, function (e) { b.textContent = t('update.check'); ui.toast(t('error.network') + ' (' + errMsg(e) + ')'); });
        });
        panel.appendChild(b);
        // Diagnostic de fluidité (maison seulement, absent de la version publique)
        if (!IPTV.license.required()) {
        panel.appendChild(head(t('perf.title')));
        panel.appendChild(note(t('perf.note')));
        var pb = btn(t(nav.perf() ? 'perf.on' : 'perf.off'), nav.perf() ? 'on' : '', function () {
          var on = nav.perf(!nav.perf());
          pb.textContent = t(on ? 'perf.on' : 'perf.off');
          pb.classList.toggle('on', on);
        });
        panel.appendChild(pb);
        }
        // Version publique : état de la licence, achat possible pendant l'essai
        var L = IPTV.license;
        if (L.required()) {
          panel.appendChild(head(t('lic.section')));
          panel.appendChild(note(L.paid() ? t('lic.active') : t('lic.trialLeft', { n: L.trialLeft() })));
          if (L.paid() && L.recoveryKey()) panel.appendChild(note(t('lic.rkShow', { key: L.recoveryKey() })));
          if (!L.paid()) panel.appendChild(btn(t('lic.buy'), 'primary', function () { ui.show('license', { canSkip: true }); }));
        }
        // Canal Test (maison seulement, absent de la version publique) : charge docs/beta/ au lieu de la version publiée (voir app.betaWanted)
        if (!L.required()) {
        var beta = IPTV.app.betaWanted();
        panel.appendChild(head(t('beta.title')));
        panel.appendChild(note(t(IPTV.BETA ? 'beta.running' : 'beta.note')));
        panel.appendChild(btn(t(beta ? 'beta.on' : 'beta.off'), beta ? 'on' : '', function () {
          IPTV.app.setBeta(!beta);
          ui.toast(t('beta.restart'), 3000);
          setTimeout(function () { location.reload(); }, 1500);
        }));
        }
      };

      R.sources = function () {
        panel.appendChild(head(t('settings.sources')));
        var list = IPTV.catalog.sources();
        if (!list.length) panel.appendChild(note(t('source.empty')));
        if (list.length > 1) panel.appendChild(note(t('source.oneAtATime')));
        var activeId = IPTV.catalog.activeId();
        list.forEach(function (s) {
          var on = s.id === activeId;
          var desc = (s.type === 'xtream' ? t('source.xtream') + ' · ' + hostOf(s.server) + ' · ' + (s.username || '') + ' · •••' : t('source.m3u') + ' · ' + hostOf(s.url));
          var line = el('div.st-src' + (on ? '' : '.off'), {}, [
            el('div.st-src-info', {}, [el('div.st-src-name', { text: s.name }), el('div.st-src-desc', { text: desc })]),
            el('div.st-src-btns', {}, [
              // Une seule playlist utilisée : « Utiliser » bascule dessus
              btn(t(on ? 'source.inUse' : 'source.use'), on ? 'on' : '', function () {
                if (on) return;
                ui.switchSource(s.id).then(function () { if (panel.isConnected) rerender('tg' + s.id); });
              }, 'tg' + s.id),
              btn(t('btn.edit'), '', function () {
                ui.show('sourceEdit', { id: s.id, onDone: function () { ui.back(); } });
              }, 'ed' + s.id),
              btn(t('btn.delete'), 'danger', function () {
                ui.popup({
                  title: t('btn.delete'), body: t('source.deleteConfirm', { name: s.name }),
                  buttons: [{ label: t('btn.cancel'), value: false }, { label: t('btn.delete'), value: true }]
                }).then(function (ok) {
                  if (!ok) return;
                  IPTV.catalog.saveSources(IPTV.catalog.sources().filter(function (x) { return x.id !== s.id; }));
                  rerender();
                  reloadCatalog();
                });
              }, 'rm' + s.id)
            ])
          ]);
          panel.appendChild(line);
        });
        panel.appendChild(btn(t('source.add'), 'primary', function () {
          ui.show('sourceEdit', { onDone: function () { ui.back(); } });
        }, 'add'));
      };

      R.tmdb = function () {
        panel.appendChild(head(t('settings.tmdb')));
        panel.appendChild(note(t('settings.tmdbHint')));
        var s = IPTV.store.get('settings') || {};
        var key = String(s.tmdbKey || '');
        panel.appendChild(el('p.st-big', { text: key ? t('settings.tmdbSet') + ' ••••' + key.slice(-4) : t('settings.tmdbNone') }));
        panel.appendChild(btn(t('settings.tmdbKey'), 'primary', function () {
          ui.keyboard(key, { title: t('settings.tmdbKey') }).then(function (v) {
            if (v === null || v === undefined || !String(v).trim()) return;
            var s2 = IPTV.store.get('settings') || {};
            s2.tmdbKey = String(v).trim();
            IPTV.store.set('settings', s2);
            if (IPTV.artwork && IPTV.artwork.forgetFailures) IPTV.artwork.forgetFailures();
            ui.toast(t('settings.tmdbSaved'));
            rerender('tmdbkey');
          });
        }, 'tmdbkey'));
        if (key) {
          panel.appendChild(btn(t('settings.tmdbRemove'), 'danger', function () {
            var s3 = IPTV.store.get('settings') || {};
            delete s3.tmdbKey;
            IPTV.store.set('settings', s3);
            rerender('tmdbkey');
          }, 'tmdbrm'));
        }
        // QR code vers la page guidée (fichier fixe publié avec le site ; absent hors ligne ou sur la version de la maison : masqué)
        var qrImg = el('img.tmdb-qr', { src: IPTV.app.remoteBase() + 'tmdb-qr.svg?v=' + encodeURIComponent(IPTV.VERSION || ''), alt: '' });
        var qrBox = el('div.st-step.tmdb-qrbox', { 'data-focus': '' }, [qrImg, el('div.st-note', { text: t('tmdb.qrNote') })]);
        qrImg.addEventListener('error', function () { qrBox.style.display = 'none'; });
        panel.appendChild(qrBox);
        panel.appendChild(note(t('tmdb.attribution')));
        tuto('tmdb.tutoTitle', ['tmdb.t1', 'tmdb.t2', 'tmdb.t3', 'tmdb.t4']);
      };

      function catAction(kind, c) {
        var hidden = ui.catHidden(kind).indexOf(c.id) >= 0;
        ui.popup({
          title: c.name,
          list: [
            { label: t(hidden ? 'settings.show' : 'settings.hide'), value: 'h' },
            { label: t('settings.moveUp'), value: 'u' },
            { label: t('settings.moveDown'), value: 'd' }
          ]
        }).then(function (v) {
          if (v === 'h') ui.catSetHidden(kind, c.id, !hidden);
          else if (v === 'u') ui.catMove(kind, c.id, -1);
          else if (v === 'd') ui.catMove(kind, c.id, 1);
          if (v) rerender('c' + c.id);
        });
      }

      R.categories = function () {
        panel.appendChild(head(t('settings.categories')));
        var tabs = el('div.st-tabs');
        ['live', 'movie', 'series'].forEach(function (k) {
          var b = btn(t(KIND_LABEL[k]), st.kind === k ? 'on' : '', function () { st.kind = k; st.checked = {}; st.filter = ''; rerender('kt' + k); }, 'kt' + k);
          tabs.appendChild(b);
        });
        panel.appendChild(tabs);
        var hid = ui.catHidden(st.kind);
        var all = ui.catOrdered(st.kind);
        if (!st.checked) st.checked = {};
        // « Cocher par mot » filtre aussi la liste : seules les catégories trouvées restent affichées
        var fw = st.multi && st.filter ? util.norm(st.filter) : '';
        var cats = fw ? all.filter(function (c) { return util.norm(c.name).indexOf(fw) >= 0; }) : all;
        function checkedIds() {
          return cats.filter(function (c) { return st.checked[c.id]; }).map(function (c) { return c.id; });
        }
        function bulkApply(hide) {
          var ids = checkedIds();
          if (!ids.length) return;
          ui.catSetHiddenMany(st.kind, ids, hide);
          st.checked = {};
          ui.toast(t(hide ? 'settings.bulkHidden' : 'settings.bulkShown', { n: ids.length }));
          rerender(hide ? 'bk-hide' : 'bk-show');
        }
        var bulk = el('div.st-bulk');
        if (!st.multi) {
          bulk.appendChild(btn(t('settings.multi'), '', function () { st.multi = true; st.checked = {}; rerender('bk-all'); }, 'bk-multi'));
        } else {
          bulk.appendChild(btn(t('settings.checkAll'), '', function () {
            cats.forEach(function (c) { st.checked[c.id] = true; });
            rerender('bk-all');
          }, 'bk-all'));
          bulk.appendChild(btn(t('settings.uncheckAll'), '', function () { st.checked = {}; rerender('bk-none'); }, 'bk-none'));
          bulk.appendChild(btn(t('settings.checkWord'), '', function () {
            ui.keyboard(st.filter || '', { title: t('settings.checkWord') }).then(function (v) {
              var w = util.norm(v);
              if (v !== null && v !== undefined && w) {
                st.filter = String(v).trim();
                all.forEach(function (c) { if (util.norm(c.name).indexOf(w) >= 0) st.checked[c.id] = true; });
              }
              rerender('bk-word');
            });
          }, 'bk-word'));
          if (st.filter) {
            bulk.appendChild(btn(t('settings.clearFilter', { w: st.filter }), 'on', function () { st.filter = ''; rerender('bk-word'); }, 'bk-filter'));
          }
          bulk.appendChild(btn(t('settings.hideSel'), '', function () { bulkApply(true); }, 'bk-hide'));
          bulk.appendChild(btn(t('settings.showSel'), '', function () { bulkApply(false); }, 'bk-show'));
          bulk.appendChild(btn(t('settings.multiDone'), 'primary', function () { st.multi = false; st.checked = {}; st.filter = ''; rerender('bk-multi'); }, 'bk-done'));
          bulk.appendChild(el('span.st-count', { text: t('settings.checkedCount', { n: checkedIds().length }) }));
        }
        panel.appendChild(bulk);
        if (!cats.length) panel.appendChild(note(fw ? t('settings.filterNone', { w: st.filter }) : t('browse.empty')));
        cats.forEach(function (c) {
          var h = hid.indexOf(c.id) >= 0;
          var on = !!(st.multi && st.checked[c.id]);
          var b = el('button.st-row.st-catrow' + (h ? '.hidden' : '') + (on ? '.checked' : ''), { 'data-focus': '', type: 'button', 'data-key': 'c' + c.id }, [
            st.multi ? el('span.st-check', { text: on ? '☑' : '☐' }) : null,
            el('span.st-eye', { text: h ? '✕' : '✓' }),
            el('span.st-row-l', { text: c.name }),
            h ? el('span.st-row-r', { text: t('settings.hidden') }) : null
          ]);
          b._cat = c;
          b.addEventListener('click', function () {
            if (st.multi) { toggleChecked(c.id); rerender('c' + c.id); } else catAction(st.kind, c);
          });
          panel.appendChild(b);
        });
      };

      function toggleChecked(id) {
        if (!st.checked) st.checked = {};
        if (st.checked[id]) delete st.checked[id]; else st.checked[id] = true;
      }
      root._toggleChecked = toggleChecked;

      R.live = function () {
        panel.appendChild(head(t('settings.liveChannels')));
        var s = IPTV.store.get('settings') || {};
        var on = s.groupQualities !== false;
        panel.appendChild(btn(t(on ? 'settings.groupOn' : 'settings.groupOff'), on ? 'on' : '', function () {
          var s2 = IPTV.store.get('settings') || {};
          s2.groupQualities = !on;
          IPTV.store.set('settings', s2);
          IPTV.catalog.regroup();
          rerender('grp');
        }, 'grp'));
        panel.appendChild(note(t('settings.groupNote')));
        panel.appendChild(head(t('settings.defaultQuality')));
        var cur = s.liveQuality || 'best';
        [['best', t('settings.qBest')], ['4K', '4K'], ['FHD', 'FHD'], ['HD', 'HD'], ['SD', 'SD']].forEach(function (q) {
          panel.appendChild(btn(q[1], cur === q[0] ? 'on' : '', function () {
            var s3 = IPTV.store.get('settings') || {};
            s3.liveQuality = q[0];
            IPTV.store.set('settings', s3);
            rerender('lq' + q[0]);
          }, 'lq' + q[0]));
        });
        if (s.chanQuality && Object.keys(s.chanQuality).length) {
          panel.appendChild(btn(t('settings.forgetQualities'), 'danger', function () {
            var s4 = IPTV.store.get('settings') || {};
            delete s4.chanQuality;
            IPTV.store.set('settings', s4);
            ui.toast(t('settings.qualitiesForgotten'));
            rerender('lqbest');
          }, 'cqrm'));
        }
      };

      R.likes = function () {
        panel.appendChild(head(t('likes.title')));
        var p = IPTV.profiles.current();
        var n = p ? IPTV.profiles.likes(p.id).length : 0;
        panel.appendChild(note(n ? t('likes.count', { n: n }) : t('likes.none')));
        panel.appendChild(btn(t('likes.title'), 'primary', function () {
          if (!p) return;
          ui.show('likes', { profileId: p.id });
        }, 'likes'));
        // Langue des recommandations (accueil : Recommandé, Parce que…, Ajoutés récemment)
        var s = IPTV.store.get('settings', {}) || {}, fr = (s.recoLang || 'fr') === 'fr';
        panel.appendChild(head(t('recoLang.title')));
        panel.appendChild(note(t('recoLang.note')));
        panel.appendChild(btn(t(fr ? 'recoLang.fr' : 'recoLang.all'), fr ? 'on' : '', function () {
          var s2 = IPTV.store.get('settings', {}) || {};
          s2.recoLang = fr ? 'all' : 'fr';
          IPTV.store.set('settings', s2);
          bus.emit('catalog:updated', { fresh: false }); // l'accueil recalcule ses rangées
          rerender('recoLang');
        }, 'recoLang'));
      };

      R.kids = function () {
        panel.appendChild(head(t('settings.kidCats')));
        if (!st.kidSel) { st.kidSel = {}; IPTV.kids.allowedList().forEach(function (id) { st.kidSel[id] = true; }); }
        var bar = el('div.st-tabs', {}, [
          btn(t('settings.auto'), '', function () {
            IPTV.kids.resetAuto();
            st.kidSel = null;
            ui.toast(t('settings.autoDone'));
            rerender('auto');
          }, 'auto'),
          btn(t('btn.save'), 'primary', function () {
            var ids = [];
            Object.keys(st.kidSel).forEach(function (k) { if (st.kidSel[k]) ids.push(k); });
            IPTV.kids.setAllowed(ids);
            ui.toast(t('settings.saved'));
          }, 'save')
        ]);
        panel.appendChild(bar);
        ['live', 'movie', 'series'].forEach(function (k) {
          IPTV.catalog.allCategories(k).forEach(function (c) {
            var on = !!st.kidSel[c.id];
            var b = el('button.st-row' + (on ? '.checked' : ''), { 'data-focus': '', type: 'button', 'data-key': 'k' + c.id }, [
              el('span.st-box', { text: on ? '✓' : '' }),
              el('span.st-row-l', { text: c.name }),
              el('span.st-row-r', { text: t(KIND_LABEL[k]) })
            ]);
            b.addEventListener('click', function () {
              st.kidSel[c.id] = !st.kidSel[c.id];
              b.classList.toggle('checked', !!st.kidSel[c.id]);
              b.firstChild.textContent = st.kidSel[c.id] ? '✓' : '';
            });
            panel.appendChild(b);
          });
        });
      };

      function changePin() {
        var pp = IPTV.profiles.parentPin;
        var step = pp.isSet()
          ? ui.pinPrompt(t('pin.old'), { check: pp.check }).then(function (p) { return p !== null; })
          : Promise.resolve(true);
        step.then(function (ok) {
          if (!ok) return;
          ui.pinPrompt(t('pin.new')).then(function (a) {
            if (a === null) return;
            ui.pinPrompt(t('pin.confirm')).then(function (b) {
              if (b === null) return;
              if (a !== b) { ui.toast(t('pin.mismatch')); return; }
              pp.set(a);
              ui.toast(t('pin.changed'));
            });
          });
        });
      }

      R.pin = function () {
        panel.appendChild(head(t('settings.pin')));
        panel.appendChild(btn(t('settings.parentPin'), 'primary', changePin));
      };

      R.refresh = function () {
        panel.appendChild(head(t('settings.refresh')));
        var b = btn(t('settings.refresh'), 'primary', function () {
          ui.refreshPlaylist(b, { label: t('settings.refresh') });
        });
        panel.appendChild(b);
      };

      function showExport() {
        var code = IPTV.store.exportAll();
        var box = el('div.code-box', { 'data-focus': '' }, [el('div.code-txt', { text: code })]);
        var wrap = el('div', {}, [el('div.st-note', { text: t('settings.exportHelp') }), box]);
        ui.popup({
          title: t('settings.exportCode'), body: wrap,
          buttons: [{ label: t('btn.close'), value: null }],
          onKey: function (code2) {
            var K = nav.KEYS, f = nav.current();
            if (f !== box) return false;
            var max = box.scrollHeight - box.clientHeight;
            if (code2 === K.DOWN && box.scrollTop < max - 1) { box.scrollTop = Math.min(max, box.scrollTop + 160); return true; }
            if (code2 === K.UP && box.scrollTop > 0) { box.scrollTop = Math.max(0, box.scrollTop - 160); return true; }
            return false;
          }
        });
      }

      function afterImport() {
        ui.toast(t('settings.importDone'));
        setTimeout(function () { location.reload(); }, 900);
      }

      var LAST_IP = 'transfer.lastIp';
      function sendTransfer() {
        var last = IPTV.store.get(LAST_IP) || '192.168.';
        ui.keyboard(last, { title: t('transfer.ipTitle') }).then(function (v) {
          var ip = String(v || '').trim();
          if (!ip) return;
          if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) { ui.toast(t('transfer.badIp'), 5000); return; }
          IPTV.store.set(LAST_IP, ip);
          var ld = ui.loading(t('transfer.sending'));
          IPTV.app.sendTransfer(ip).then(function () {
            ld.close(); ui.toast(t('transfer.sent'), 6000);
          }, function (e) { ld.close(); ui.toast(errMsg(e), 7000); });
        });
      }

      function receiveTransfer() {
        var ip = AndroidApp.ip() || '?';
        var h = {};
        IPTV.app.setReceiver({
          onData: function (str, from) {
            IPTV.app.setReceiver(null);
            if (h.close) h.close(null);
            ui.popup({
              title: t('transfer.confirmTitle'),
              body: t('transfer.confirm', { from: from }),
              buttons: [{ label: t('transfer.replace'), value: true, primary: true }, { label: t('btn.cancel'), value: null }]
            }).then(function (ok) {
              if (!ok) return;
              if (IPTV.store.importAll(str)) afterImport(); else ui.toast(t('settings.importError'));
            });
          }
        });
        ui.popup({
          title: t('transfer.receive'), handle: h,
          body: t('transfer.waiting', { ip: ip }),
          buttons: [{ label: t('btn.cancel'), value: null }]
        }).then(function () { IPTV.app.setReceiver(null); }); // Annuler / Retour : plus rien n'est accepté
      }

      // Synchronisation avec l'autre TV : le Chromecast est le relais, la Samsung lui parle
      R.sync = function () {
        var S = IPTV.sync, on = IPTV.store.get('sync.on', false) === true;
        panel.appendChild(head(t('sync.title')));
        panel.appendChild(note(t('sync.note')));
        // Deux Google TV : l'une est le relais, l'autre se connecte à elle (réglage par TV)
        if (window.AndroidApp && AndroidApp.syncGet) {
          var asClient = IPTV.store.get('sync.client', false) === true;
          panel.appendChild(btn(t(asClient ? 'sync.modeClient' : 'sync.modeHub'), '', function () {
            IPTV.store.set('sync.client', !asClient);
            rerender('sync-mode');
          }, 'sync-mode'));
        }
        if (S.isHub()) {
          panel.appendChild(note(t('sync.hubIs', { ip: AndroidApp.ip() || '?' })));
          var pk = AndroidApp.syncKey ? String(AndroidApp.syncKey() || '') : '';
          if (pk) panel.appendChild(el('p.st-big', { text: t('sync.keyIs', { key: pk.slice(0, 4) + '-' + pk.slice(4) }) }));
        } else {
          var ip = IPTV.store.get('sync.hub', '');
          // Recherche sur le Wi-Fi (le Chromecast peut changer d'adresse) ; elle est aussi refaite seule si le relais ne répond plus
          var fb = btn(t('sync.find'), ip ? '' : 'primary', function () {
            fb.textContent = t('sync.finding');
            S.discover().then(function (found) {
              if (!panel.isConnected) return;
              if (!found) { ui.toast(t('sync.notFound'), 6000); rerender('sync-find'); return; }
              IPTV.store.set('sync.on', true);
              ui.toast(t('sync.found', { ip: found }), 4000);
              rerender('sync-now');
              S.now();
            });
          }, 'sync-find');
          panel.appendChild(fb);
          if (window.SHELL_EDITION === 'public') {
            var sk = S.key();
            panel.appendChild(btn(sk ? t('sync.keySet', { key: sk.slice(0, 4) + '-' + sk.slice(4) }) : t('sync.keyEnter'), sk ? '' : 'primary', function () {
              ui.keyboard(sk, { title: t('sync.keyTitle') }).then(function (v) {
                if (v === null || v === undefined) return;
                S.setKey(v);
                rerender('sync-key');
                S.now();
              });
            }, 'sync-key'));
          }
          panel.appendChild(btn(ip ? t('sync.hubIp', { ip: ip }) : t('sync.setHub'), '', function () {
            ui.keyboard(ip || '192.168.', { title: t('sync.hubTitle') }).then(function (v) {
              var nip = String(v || '').trim();
              if (!nip) return;
              if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(nip)) { ui.toast(t('transfer.badIp'), 5000); return; }
              IPTV.store.set('sync.hub', nip);
              IPTV.store.set('sync.on', true);
              rerender('sync-now');
              S.now();
            });
          }, 'sync-hub'));
        }
        panel.appendChild(btn(t(on ? 'sync.on' : 'sync.off'), on ? 'primary' : '', function () {
          IPTV.store.set('sync.on', !on);
          rerender('sync-toggle');
          if (!on) S.now();
        }, 'sync-toggle'));
        if (S.enabled()) {
          var b = btn(t('sync.now'), '', function () {
            b.textContent = t('sync.running');
            S.now(true).then(function (ok) {
              if (!panel.isConnected) return;
              ui.toast(t(ok ? 'sync.done' : 'sync.failed', { err: S.status().err }), 5000);
              rerender('sync-now');
            });
          }, 'sync-now');
          panel.appendChild(b);
          var st = S.status();
          panel.appendChild(note(st.err ? t('sync.failed', { err: st.err }) :
            st.ok ? t('sync.last', { time: util.fmtClock(st.ok) }) : ''));
        }
        tuto('sync.tutoTitle', window.AndroidApp ? ['sync.t1', 'sync.t2', 'sync.t3', 'sync.t4', 'sync.t5'] : ['sync.s1', 'sync.s2', 'sync.s3']);
      };

      // Mode Noël et niveau d'animation (par profil)
      R.season = function () {
        panel.appendChild(head(t('xmas.section')));
        var X = IPTV.xmas;
        function choice(titleKey, values, current, labelPrefix, apply, key) {
          panel.appendChild(note(t(titleKey)));
          values.forEach(function (v) {
            panel.appendChild(btn(t(labelPrefix + v), current === v ? 'primary' : '', function () {
              apply(v);
              rerender(key + v);
            }, key + v));
          });
        }
        choice('xmas.modeTitle', ['auto', 'on', 'off'], X.mode(), 'xmas.mode.', X.setMode, 'xm-');
        panel.appendChild(note(t('xmas.modeNote')));
        choice('xmas.animTitle', ['full', 'reduced', 'off'], X.anim(), 'xmas.anim.', X.setAnim, 'xa-');
      };

      R.backup = function () {
        panel.appendChild(head(t('settings.backup')));
        panel.appendChild(btn(t('settings.export'), 'primary', showExport));
        // Fichier : clé USB / Documents sur Samsung, téléchargement dans le navigateur ; rien sur Google TV (pas d'accès fichiers)
        var fileOk = !!(window.tizen && tizen.filesystem) || !window.AV;
        if (fileOk && IPTV.app && IPTV.app.exportToFile) {
          panel.appendChild(btn(t('settings.exportFile'), '', function () {
            IPTV.app.exportToFile().then(function (p) { ui.toast(t('settings.exportedTo', { path: p })); }, function (e) { ui.toast(errMsg(e), 5000); });
          }));
        }
        // Transfert direct vers / depuis l'autre TV (même Wi-Fi)
        panel.appendChild(btn(t('transfer.send'), '', sendTransfer));
        if (IPTV.app.canReceive()) panel.appendChild(btn(t('transfer.receive'), '', receiveTransfer));
        panel.appendChild(btn(t('settings.importCode'), '', function () {
          ui.keyboard('', { title: t('settings.exportCode') }).then(function (v) {
            if (v === null || !String(v).trim()) return;
            if (IPTV.store.importAll(String(v).trim())) afterImport(); else ui.toast(t('settings.importError'));
          });
        }));
        if (fileOk && IPTV.app && IPTV.app.importFromFile) {
          panel.appendChild(btn(t('settings.importFile'), '', function () {
            IPTV.app.importFromFile().then(afterImport, function (e) { ui.toast(errMsg(e), 5000); });
          }));
        }
        if (IPTV.app.canReceive()) tuto('bk.tutoTitle', ['bk.t1', 'bk.t2', 'bk.t3', 'bk.t4']);
      };

      R.profile = function () {
        panel.appendChild(head(t('settings.switchProfile')));
        panel.appendChild(btn(t('settings.switchProfile'), 'primary', function () {
          if (IPTV.app && IPTV.app.showProfiles) IPTV.app.showProfiles(); else ui.reset('profiles');
        }));
      };

      function renderSection() {
        panel.textContent = '';
        (R[st.sec] || R.version)();
        ui.colorHints(st.sec === 'categories'
          ? [{ color: 'green', label: t(st.multi ? 'hint.check' : 'hint.hide') }, { color: 'yellow', label: t('hint.up') }, { color: 'blue', label: t('hint.down') }]
          : null);
      }

      function selectSection(id) {
        if (id === st.sec) return;
        st.sec = id;
        Object.keys(secBtns).forEach(function (k) { secBtns[k].classList.toggle('sel', k === id); });
        renderSection();
        panel.scrollTop = 0;
      }

      SECTIONS.forEach(function (s) {
        var b = el('button.st-sec' + (s.id === st.sec ? '.sel' : ''), { 'data-focus': '', type: 'button', 'data-sec': s.id, text: t(s.label) });
        b.addEventListener('click', function () {
          selectSection(s.id);
          var f = panel.querySelector('[data-focus]');
          if (f) nav.focus(f);
        });
        secBtns[s.id] = b;
        secBox.appendChild(b);
      });

      var secTimer = null;
      function onFocus(f) {
        if (!root.isConnected) return;
        if (f && f.hasAttribute && f.hasAttribute('data-sec') && secBox.contains(f)) {
          clearTimeout(secTimer);
          secTimer = setTimeout(function () { selectSection(f.getAttribute('data-sec')); }, 120);
        }
      }
      bus.on('nav:focus', onFocus);

      root._st = st;
      root._rerender = rerender;
      root._render = renderSection;
      renderSection();
      return root;
    },

    onShow: function (root) {
      active = root;
      root._render();
      if (IPTV.kids.active() && !root._verified) {
        setTimeout(function () {
          if (Date.now() - (ui.parentAt || 0) < 20000) { root._verified = true; return; }
          ui.requireParent().then(function (ok) {
            if (ok) { root._verified = true; return; }
            if (!ui.back()) ui.show('home', {}, { replace: true });
          });
        }, 0);
      }
    },

    onHide: function () { active = null; },

    onKey: function (code) {
      if (!active || active._st.sec !== 'categories') return false;
      var K = nav.KEYS, f = nav.current();
      if (!f || !f._cat || !active.contains(f)) return false;
      var c = f._cat, kind = active._st.kind;
      if (code === K.GREEN && active._st.multi) { active._toggleChecked(c.id); active._rerender('c' + c.id); return true; }
      if (code === K.GREEN) { ui.catSetHidden(kind, c.id, ui.catHidden(kind).indexOf(c.id) < 0); active._rerender('c' + c.id); return true; }
      if (code === K.YELLOW) { ui.catMove(kind, c.id, -1); active._rerender('c' + c.id); return true; }
      if (code === K.BLUE) { ui.catMove(kind, c.id, 1); active._rerender('c' + c.id); return true; }
      return false;
    },

    onBack: function () {
      var f = nav.current(), cur = ui.current();
      if (!f || !cur) return false;
      var root = cur.el;
      if (f.closest('.st-panel')) {
        var s = root.querySelector('.st-sec.sel');
        if (s) { nav.focus(s); return true; }
        return false;
      }
      if (!ui.back()) ui.show('home', {}, { replace: true });
      return true;
    }
  };
})(window.IPTV);


/* ---- ui/screens/license.js ---- */
(function (IPTV) {
  'use strict';
  var el = IPTV.util.el;
  var ui = IPTV.ui;
  function t(k, v) { return IPTV.i18n.t(k, v); }

  // =====================================================================
  // Licence (version publique) : QR code d'achat, vérification automatique, récupération par e-mail
  // params.onDone : appelé une fois débloquée ; params.canSkip : essai encore en cours (bouton « Continuer l'essai »)
  // =====================================================================
  var timer = null, cur = {};
  function stop() { clearInterval(timer); timer = null; }

  ui.screens.license = {
    render: function (params) {
      params = params || {};
      cur = params;
      var L = IPTV.license;
      var code = L.code();
      var status = el('p.lic-status', { text: '' });
      var done = false;

      function unlocked() {
        if (done) return;
        done = true;
        stop();
        var go = function () { if (params.onDone) params.onDone(); else ui.back(); };
        var rk = L.recoveryKey();
        if (!rk) { ui.toast(t('lic.thanks'), 5000); go(); return; }
        // Code de récupération à noter : il sert à réinstaller la licence (avec l'e-mail du paiement)
        ui.popup({ title: t('lic.thanks'), body: t('lic.rkNote', { key: rk }), buttons: [{ label: t('btn.close'), value: true, primary: true }] }).then(go, go);
      }
      function check(manual) {
        if (manual) status.textContent = t('lic.checking');
        return L.check().then(function (ok) {
          if (ok) unlocked();
          else if (manual) status.textContent = t('lic.notYet');
        }, function () { if (manual) status.textContent = t('lic.offline'); });
      }

      var qr = el('img.lic-qr', { src: L.qrUrl(), alt: '' });
      qr.addEventListener('error', function () { status.textContent = t('lic.offline'); });

      var btns = [
        ui.button(t('lic.check'), { class: 'btn primary', 'data-autofocus': '' }, function () { check(true); }),
        ui.button(t('lic.restore'), { class: 'btn' }, function () {
          ui.keyboard('', { title: t('lic.email') }).then(function (email) {
            if (!email) return;
            ui.keyboard('', { title: t('lic.recoveryKey') }).then(function (key) {
              if (!key) return;
              status.textContent = t('lic.checking');
              L.restore(email, key).then(function (ok) {
                if (ok) unlocked(); else status.textContent = t('lic.unknownEmail');
              }, function () { status.textContent = t('lic.offline'); });
            });
          });
        })
      ];
      if (params.canSkip) btns.push(ui.button(t('lic.later', { n: L.trialLeft() }), { class: 'btn' }, function () { stop(); if (params.onDone) params.onDone(); else ui.back(); }));

      stop();
      timer = setInterval(function () { check(false); }, 5000); // paiement fait sur le téléphone : déblocage tout seul

      return el('div.lic-screen', {}, [
        el('div.lic-card', {}, [
          el('div.lic-text', {}, [
            el('h1.lic-title', { text: params.canSkip ? t('lic.titleTrial', { n: L.trialLeft() }) : t('lic.titleEnd') }),
            el('p', { text: t('lic.intro', { price: t('lic.price') }) }),
            el('p.dim', { text: t('lic.how') }),
            el('p.lic-code', { text: t('lic.code', { code: code.slice(0, 4) + '-' + code.slice(4) }) }),
            el('p.lic-legal', { text: t('lic.legal') }),
            el('div.lic-btns', {}, btns),
            status
          ]),
          qr
        ])
      ]);
    },
    onHide: stop,
    // Essai terminé : Retour ne contourne pas l'écran (on quitte l'appli)
    onBack: function () {
      if (cur.canSkip) { stop(); return false; }
      IPTV.app.quit && IPTV.app.quit();
      return true;
    }
  };
})(window.IPTV);


/* ---- player/player.js ---- */
(function (IPTV) {
  'use strict';
  var util = IPTV.util, el = util.el, t = function (k, v) { return IPTV.i18n.t(k, v); };

  /* ------------------------------------------------------------------
   * Backends : AVPlay (TV) ou <video> (navigateur de développement).
   * Interface commune : open(url, cb) , play, pause, seek(sec), time(), duration(),
   * tracks() -> {audio:[{index,label}], text:[...]}, setTrack(type, index), aspect(mode), close()
   * cb = {onReady, onEnd, onError, onBuffering(bool), onSubtitle(text)}
   * ------------------------------------------------------------------ */
  function avplayBackend() {
    var av = webapis.avplay, cbs = {}, obj = null;
    function lang(extra) {
      try { var e = JSON.parse(extra); return (e.language || e.track_lang || e.lang || '').toUpperCase(); } catch (x) { return ''; }
    }
    var ASPECT = {
      auto: 'PLAYER_DISPLAY_MODE_AUTO_ASPECT_RATIO', fit: 'PLAYER_DISPLAY_MODE_LETTER_BOX',
      full: 'PLAYER_DISPLAY_MODE_FULL_SCREEN', zoom: 'PLAYER_DISPLAY_MODE_CROPPED_FULL'
    };
    return {
      name: 'avplay',
      mount: function (container) {
        obj = el('object#av-player', { type: 'application/avplayer' });
        container.appendChild(obj);
      },
      open: function (url, cb, startSec) {
        cbs = cb;
        try { av.stop(); av.close(); } catch (e) { /* rien */ }
        av.open(url);
        av.setDisplayRect(0, 0, 1920, 1080);
        av.setListener({
          onbufferingstart: function () { cbs.onBuffering(true); },
          onbufferingcomplete: function () { cbs.onBuffering(false); },
          onstreamcompleted: function () { cbs.onEnd(); },
          onerror: function (e) { cbs.onError(String(e)); },
          onsubtitlechange: function (dur, text) { cbs.onSubtitle(text, dur); },
          onevent: function () {}, oncurrentplaytime: function () {}, ondrmevent: function () {}
        });
        try { av.setTimeoutForBuffering(20); } catch (e) { /* optionnel */ }
        // Flux adaptatifs : démarrer sur la meilleure qualité possible
        try { if (/\.m3u8(\?|$)/i.test(url)) av.setStreamingProperty('ADAPTIVE_INFO', 'STARTBITRATE=HIGHEST'); } catch (e) { /* optionnel */ }
        // Réponses d'un flux remplacé entre-temps (changement de qualité, zapping) : ignorées
        av.prepareAsync(function () {
          if (cbs !== cb) return;
          var go = function () { if (cbs !== cb) return; av.play(); cb.onReady(); };
          if (startSec > 0) av.seekTo(Math.floor(startSec * 1000), go, go); else go();
        }, function (e) { if (cbs === cb) cb.onError(String(e)); });
      },
      play: function () { try { av.play(); } catch (e) { /* rien */ } },
      pause: function () { try { av.pause(); } catch (e) { /* rien */ } },
      paused: function () { try { return av.getState() === 'PAUSED'; } catch (e) { return false; } },
      seek: function (sec) { try { av.seekTo(Math.max(0, Math.floor(sec * 1000)), function () {}, function () {}); } catch (e) { /* rien */ } },
      // Vitesse : AVPlay (Samsung) n'accepte que des entiers ; la coquille Android (ExoPlayer) accepte tout
      speeds: function () { return av.setRate ? [0.5, 0.75, 1, 1.25, 1.5, 2] : [1, 2]; },
      setSpeed: function (r) {
        try { if (av.setRate) av.setRate(r); else av.setSpeed(r); return true; } catch (e) { console.warn('[player] vitesse', e); return false; }
      },
      time: function () { try { return av.getCurrentTime() / 1000; } catch (e) { return 0; } },
      duration: function () { try { var d = av.getDuration(); return d > 0 ? d / 1000 : 0; } catch (e) { return 0; } },
      tracks: function () {
        var out = { audio: [], text: [] };
        try {
          av.getTotalTrackInfo().forEach(function (tr) {
            var l = lang(tr.extra_info);
            if (tr.type === 'AUDIO') out.audio.push({ index: tr.index, label: l || ('Piste ' + (out.audio.length + 1)) });
            if (tr.type === 'TEXT' || tr.type === 'SUBTITLE') out.text.push({ index: tr.index, label: l || ('Sous-titres ' + (out.text.length + 1)) });
          });
          var cur = av.getCurrentStreamInfo() || [];
          cur.forEach(function (c) {
            var list = c.type === 'AUDIO' ? out.audio : (c.type === 'TEXT' ? out.text : null);
            if (list) list.forEach(function (x) { x.active = x.index === c.index; });
          });
        } catch (e) { /* pas d'info de pistes */ }
        return out;
      },
      setTrack: function (type, index) {
        try {
          if (type === 'text' && index < 0) { av.setSilentSubtitle(true); return; }
          if (type === 'text') av.setSilentSubtitle(false);
          av.setSelectTrack(type === 'audio' ? 'AUDIO' : 'TEXT', index);
        } catch (e) { console.warn('[player] piste', e); }
      },
      aspect: function (mode) {
        try { av.setDisplayMethod(ASPECT[mode] || ASPECT.auto); }
        catch (e) { try { av.setDisplayMethod(ASPECT.full); } catch (e2) { /* rien */ } }
      },
      suspend: function () { try { av.suspend(); } catch (e) { /* rien */ } },
      restore: function () { try { av.restore(); } catch (e) { /* rien */ } },
      close: function () { try { av.stop(); av.close(); } catch (e) { /* rien */ } }
    };
  }

  function videoBackend() {
    var v = null, cbs = {}, hls = null;
    var FIT = { auto: 'contain', fit: 'contain', full: 'fill', zoom: 'cover' };
    return {
      name: 'video',
      mount: function (container) {
        v = el('video#av-video', { playsinline: true });
        container.appendChild(v);
        v.addEventListener('ended', function () { cbs.onEnd && cbs.onEnd(); });
        v.addEventListener('error', function () { cbs.onError && cbs.onError('code ' + (v.error ? v.error.code : '?')); });
        v.addEventListener('waiting', function () { cbs.onBuffering && cbs.onBuffering(true); });
        v.addEventListener('playing', function () { cbs.onBuffering && cbs.onBuffering(false); });
      },
      open: function (url, cb, startSec) {
        cbs = cb;
        v.src = url;
        v.onloadedmetadata = function () {
          if (startSec > 0) v.currentTime = startSec;
          v.play().then(function () { if (cbs === cb) cb.onReady(); }, function (e) { if (cbs === cb) cb.onError(String(e)); });
          v.onloadedmetadata = null;
        };
      },
      play: function () { v.play(); }, pause: function () { v.pause(); }, paused: function () { return v.paused; },
      seek: function (s) { v.currentTime = Math.max(0, s); },
      speeds: function () { return [0.5, 0.75, 1, 1.25, 1.5, 2]; },
      setSpeed: function (r) { v.playbackRate = r; return true; },
      time: function () { return v.currentTime || 0; },
      duration: function () { return isFinite(v.duration) ? v.duration : 0; },
      tracks: function () {
        var out = { audio: [], text: [] }, at = v.audioTracks || [], tt = v.textTracks || [];
        for (var i = 0; i < at.length; i++) out.audio.push({ index: i, label: at[i].language || ('Piste ' + (i + 1)), active: at[i].enabled });
        for (var j = 0; j < tt.length; j++) out.text.push({ index: j, label: tt[j].language || ('Sous-titres ' + (j + 1)), active: tt[j].mode === 'showing' });
        return out;
      },
      setTrack: function (type, index) {
        var list = type === 'audio' ? (v.audioTracks || []) : (v.textTracks || []);
        for (var i = 0; i < list.length; i++) {
          if (type === 'audio') list[i].enabled = i === index; else list[i].mode = i === index ? 'showing' : 'disabled';
        }
      },
      aspect: function (mode) { v.style.objectFit = FIT[mode] || 'contain'; },
      suspend: function () { v.pause(); }, restore: function () {},
      close: function () { if (hls) hls.destroy(); v.removeAttribute('src'); v.load(); }
    };
  }

  /* ------------------------------------------------------------------ */
  var backend = null, layer = null, root = null;
  var S = null; // état de la session de lecture
  // Sous-titres désactivés par défaut ; activés depuis le menu : gardés jusqu'à la fermeture de l'appli
  var subsOn = false;
  var curSpeed = 1;
  var sleepAt = 0, sleepTimer = null, sleepWarned = false; // minuteur de mise en veille (0 = désactivé) // vitesse de lecture, gardée d'un épisode à l'autre jusqu'à la fermeture du lecteur
  var hideTimer = null, saveTimer = null, tickTimer = null, numTimer = null, countdownTimer = null;

  function settings() { return IPTV.store.get('settings', {}) || {}; }

  function ensureMounted() {
    if (root) return;
    var useAv = !!(window.webapis && webapis.avplay);
    backend = useAv ? avplayBackend() : videoBackend();
    root = el('div#player.player', {}, [
      el('div.player-video'),
      el('div.player-subs'),
      el('div.player-spinner'),
      el('div.player-num'),
      el('div.player-osd'),
      el('div.player-panel'),
      el('div.player-next'),
      el('div.player-sleep'),
      el('div.player-vol'),
      el('div.player-error')
    ]);
    backend.mount(root.querySelector('.player-video'));
    document.body.appendChild(root);
    document.addEventListener('visibilitychange', function () {
      if (!S) return;
      if (document.hidden) { saveProgress(); backend.suspend(); } else { backend.restore(); }
    });
  }

  function q(sel) { return root.querySelector(sel); }

  function isLive() { return S && S.item.kind === 'live'; }

  /* ---------- Progression ---------- */
  function saveProgress() {
    if (!S || isLive() || !S.started) return;
    var pos = backend.time(), dur = backend.duration() || S.item.dur || 0;
    if (pos < 5) return;
    var it = S.item;
    IPTV.watch.setProgress(it.id, pos, dur, { kind: it.kind, seriesId: it.seriesId, season: it.season, episode: it.episode, name: it.name });
  }

  /* ---------- OSD (bandeau d'info) ---------- */
  function osdHtml() {
    var it = S.item, rows = [];
    if (isLive()) {
      var now = IPTV.epg.now(it), next = IPTV.epg.next(it);
      var pct = now ? Math.min(100, (Date.now() - now.start) / (now.stop - now.start) * 100) : 0;
      rows.push(el('div.osd-head', {}, [
        el('div.osd-num', { text: String(it.num || '') }),
        it.logo ? el('img.osd-logo', { src: it.logo, onerror: function () { this.style.display = 'none'; } }) : null,
        el('div.osd-title', { text: it.name }),
        el('div.osd-clock', { text: util.fmtClock(Date.now()) })
      ]));
      // Chaîne regroupée : toutes les qualités affichées, ◀ ▶ pour choisir, OK pour passer à la qualité choisie
      if (S.variant) {
        var vs = it.variants;
        if (S.qSel === undefined || S.qSel < 0 || S.qSel >= vs.length) S.qSel = vs.indexOf(S.variant);
        rows.push(el('div.osd-qualities', {}, [el('span.osd-label', { text: t('player.quality') })].concat(vs.map(function (v, i) {
          return el('span.osd-q' + (v === S.variant ? '.cur' : '') + (S.qMode && i === S.qSel ? '.sel' : ''), { text: v._label });
        })).concat([el('span.osd-qhint', { text: t(S.qMode ? 'player.qualityPick' : 'player.qualityHint') })])));
      }
      if (now) {
        rows.push(el('div.osd-prog', {}, [
          el('span.osd-label', { text: t('player.now') }),
          el('span.osd-time', { text: util.fmtClock(now.start) + ' – ' + util.fmtClock(now.stop) }),
          el('span.osd-ptitle', { text: now.title })
        ]));
        rows.push(el('div.osd-bar', {}, el('div.osd-fill', { style: { width: pct + '%' } })));
        if (now.desc) rows.push(el('div.osd-desc', { text: now.desc }));
      } else rows.push(el('div.osd-prog', { text: t('player.noEpg') }));
      if (next) {
        rows.push(el('div.osd-prog.osd-next', {}, [
          el('span.osd-label', { text: t('player.nextProg') }),
          el('span.osd-time', { text: util.fmtClock(next.start) }),
          el('span.osd-ptitle', { text: next.title })
        ]));
      }
    } else {
      var pos = S.seek ? S.seek.target : backend.time(), dur = backend.duration() || it.dur || 0;
      var title = it.kind === 'episode' && S.seriesName
        ? S.seriesName + ' — S' + util.pad(it.season) + 'E' + util.pad(it.episode) + (it.name && !/^S\d/i.test(it.name) ? ' · ' + it.name : '')
        : it.name;
      rows.push(el('div.osd-head', {}, [
        el('div.osd-title', { text: title }),
        el('div.osd-clock', { text: util.fmtClock(Date.now()) })
      ]));
      rows.push(el('div.osd-timeline', {}, [
        el('span.osd-time', { text: util.fmtTime(pos) }),
        el('div.osd-barbox' + (S.onBar && S.ctrl < 0 ? '.on' : ''), {}, [
          el('div.osd-bar', {}, el('div.osd-fill', { style: { width: (dur ? pos / dur * 100 : 0) + '%' } })),
          // Avance / retour rapide : bulle avec l'heure visée au-dessus de la barre
          S.onBar && S.ctrl < 0 ? el('div.osd-knob', { style: { left: (dur ? pos / dur * 100 : 0) + '%' } }) : null,
          S.seek ? el('div.osd-bubble' + (S.seek.thumbs ? '.thumb' : ''), { style: { left: Math.max(S.seek.thumbs ? 14 : 3, Math.min(S.seek.thumbs ? 86 : 97, dur ? pos / dur * 100 : 0)) + '%' } }, [
            S.seek.thumbs ? el('div.osd-tw', {}, el('img' + (S.seek.img ? '.ok' : ''), { src: S.seek.img || '', alt: '' })) : null,
            el('span', { text: util.fmtTime(pos) })
          ]) : null
        ]),
        el('span.osd-time', { text: dur ? '-' + util.fmtTime(dur - pos) : '' })
      ]));
      if (backend.paused()) rows.push(el('div.osd-paused', { text: '❚❚' }));
      var cs = controls();
      if (S.ctrl >= cs.length) S.ctrl = cs.length - 1;
      rows.push(el('div.osd-ctrls', {}, cs.map(function (c, i) {
        return el('span.osd-btn' + (i === S.ctrl ? '.sel' : '') + (c.on ? '.on' : ''), { 'data-id': c.id, html: svg(c.icon) + (c.badge ? '<b>' + c.badge + '</b>' : '') });
      }).concat([el('span.osd-cap', { text: S.ctrl >= 0 && cs[S.ctrl] ? cs[S.ctrl].label : '' })])));
    }
    // Touches de couleur toujours actives, mais plus affichées : tout passe par OK et la barre / le menu
    rows.push(el('div.osd-hints', {}, [el('span.osd-hint', { text: isLive() ? t('player.longOk') : (S.ctrl >= 0 ? t('player.ctrlHint') : S.onBar ? t('player.barHint') : t('player.vodHint')) })]));
    return rows;
  }

  /* ---------- Barre de commandes (films, épisodes) : ◀ ▶ pour choisir, OK pour valider ---------- */
  function controls() {
    var list = [], ep = !!(S.list && S.list.length > 1);
    if (ep && S.index > 0) list.push({ id: 'prev', icon: 'prev', label: t('player.prevEp'), run: function () { playIndex(S.index - 1); } });
    list.push({ id: 'back', icon: 'back', label: t('player.back10'), run: function () { seekBy(-10); } });
    list.push({ id: 'play', icon: backend.paused() ? 'play' : 'pause', label: t(backend.paused() ? 'player.play' : 'player.pause'), run: function () { togglePause(); saveProgress(); } });
    list.push({ id: 'fwd', icon: 'fwd', label: t('player.fwd10'), run: function () { seekBy(10); } });
    if (hasNext()) list.push({ id: 'next', icon: 'next', label: t('player.nextEp'), run: function () { playIndex(S.index + 1); } });
    list.push({ id: 'subs', icon: 'subs', on: subsOn, label: t('player.subs') + ' : ' + t(subsOn ? 'player.on' : 'player.off'), run: toggleSubs });
    list.push({ id: 'speed', icon: 'speed', badge: curSpeed !== 1 ? fmtSpeed(curSpeed) : '', on: curSpeed !== 1, label: t('player.speed') + ' ' + fmtSpeed(curSpeed), run: function () { openPanel('speed'); } });
    list.push({ id: 'sleep', icon: 'sleep', badge: sleepAt ? sleepLeftMin() + ' min' : '', on: !!sleepAt, label: sleepAt ? t('player.sleepLeft', { m: sleepLeftMin() }) : t('player.sleep'), run: function () { openPanel('sleep'); } });
    list.push({ id: 'more', icon: 'more', label: t('player.options') + '…', run: function () { openPanel('menu'); } });
    return list;
  }
  /* ---------- Mise en veille : arrête la lecture et ferme l'appli au bout de la durée choisie ----------
   * Une appli ne peut pas éteindre la TV (Samsung) ni le Chromecast : une fois l'appli fermée, chacun se met en veille
   * selon ses propres réglages. Avertissement 60 s avant : OK pour annuler.
   */
  function fmtDur(m) { return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + (m % 60) : ''); }
  function sleepLeftMin() { return Math.max(1, Math.ceil((sleepAt - Date.now()) / 60000)); }
  function setSleep(m) {
    clearInterval(sleepTimer); sleepTimer = null; sleepWarned = false;
    sleepAt = m ? Date.now() + m * 60000 : 0;
    if (root) q('.player-sleep').classList.remove('show');
    if (sleepAt) sleepTimer = setInterval(sleepTick, 1000);
  }
  function sleepTick() {
    var left = Math.round((sleepAt - Date.now()) / 1000);
    // Bandeau affiché : temps restant mis à jour (badge du bouton et nom du bouton choisi)
    var b = S && root.querySelector('.osd-btn[data-id="sleep"]');
    if (b && left > 0) {
      b.innerHTML = svg('sleep') + '<b>' + sleepLeftMin() + ' min</b>';
      if (b.classList.contains('sel')) q('.osd-cap').textContent = t('player.sleepLeft', { m: sleepLeftMin() });
    }
    if (left <= 0) {
      setSleep(0);
      if (S) close();
      // Chromecast autorisé (administrateur ou accessibilité) : vraie mise en veille de l'appareil ; sinon on ferme l'appli
      try { if (window.AndroidApp && AndroidApp.sleep) AndroidApp.sleep(); } catch (e) { /* ancienne coquille */ }
      if (IPTV.app.quit) IPTV.app.quit();
      return;
    }
    if (left <= 60) {
      sleepWarned = true;
      var box = q('.player-sleep');
      box.textContent = t('player.sleepWarn', { s: left });
      box.classList.toggle('show', !!S);
      if (!S && left === 60) IPTV.ui.toast(t('player.sleepWarn', { s: 60 }), 8000);
    }
  }
  var ICONS = {
    prev: '<path d="M6 5v14"/><path d="M19 5 9 12l10 7z" fill="currentColor"/>',
    next: '<path d="M18 5v14"/><path d="M5 5l10 7-10 7z" fill="currentColor"/>',
    back: '<path d="M4 12a8 8 0 1 0 2.6-5.9"/><path d="M4 3v4.5h4.5"/><text x="12.5" y="15.3" font-size="7.5" font-weight="800" text-anchor="middle" fill="currentColor" stroke="none">10</text>',
    fwd: '<path d="M20 12a8 8 0 1 1-2.6-5.9"/><path d="M20 3v4.5h-4.5"/><text x="11.5" y="15.3" font-size="7.5" font-weight="800" text-anchor="middle" fill="currentColor" stroke="none">10</text>',
    play: '<path d="M7 4.5v15l12.5-7.5z" fill="currentColor"/>',
    pause: '<path d="M7 4.5v15M17 4.5v15" stroke-width="4"/>',
    subs: '<rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M10.5 10.2a2.3 2.3 0 1 0 0 3.6M17.5 10.2a2.3 2.3 0 1 0 0 3.6"/>',
    speed: '<path d="M4 18.5a9 9 0 1 1 16 0"/><path d="M12 14.5l4.5-5"/><circle cx="12" cy="14.5" r="1.2" fill="currentColor"/>',
    sleep: '<path d="M20.5 13.5A8.5 8.5 0 1 1 10.5 3.5a6.6 6.6 0 0 0 10 10z"/>',
    more: '<circle cx="5" cy="12" r="1.8" fill="currentColor"/><circle cx="12" cy="12" r="1.8" fill="currentColor"/><circle cx="19" cy="12" r="1.8" fill="currentColor"/>'
  };
  function svg(name) {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + (ICONS[name] || '') + '</svg>';
  }
  function fmtSpeed(r) { return String(r).replace('.', ',') + '×'; }
  function ctrlIndex(id) { var cs = controls(); for (var i = 0; i < cs.length; i++) if (cs[i].id === id) return i; return 0; }
  function seekBy(step) {
    var d = backend.duration(), p = Math.max(0, Math.min(d ? d - 3 : 1e9, backend.time() + step));
    backend.seek(p); setTimeout(onTick, 300);
  }
  // Sous-titres oui / non : une seule piste → activée directement ; plusieurs → choix ; aucune → message
  function toggleSubs() {
    if (subsOn) { subsOn = false; backend.setTrack('text', -1); q('.player-subs').textContent = ''; return; }
    var tx = backend.tracks().text;
    if (!tx.length) { IPTV.ui.toast(t('player.noSubs')); return; }
    if (tx.length > 1) { openPanel('text'); return; }
    subsOn = true; backend.setTrack('text', tx[0].index);
  }

  function showOsd(ms) {
    var o = q('.player-osd');
    o.innerHTML = '';
    osdHtml().forEach(function (r) { o.appendChild(r); });
    o.classList.add('show');
    clearTimeout(hideTimer);
    if (ms !== 0) hideTimer = setTimeout(hideOsd, ms || 5000);
  }
  function hideOsd() { q('.player-osd').classList.remove('show'); if (S) { S.ctrl = -1; S.onBar = false; S.qMode = false; } }
  function osdVisible() { return q('.player-osd').classList.contains('show'); }

  /* ---------- Panneau d'options (pistes, sous-titres, format) ---------- */
  function openPanel(kind) {
    var p = q('.player-panel'), tr = backend.tracks(), items = [], title;
    if (kind === 'menu') {
      // Menu Options (appui long sur OK) : mêmes actions que les touches de couleur
      title = t('player.options');
      items = [
        { label: t('player.audio') + '…', keep: true, run: function () { openPanel('audio'); } },
        { label: t('player.subs') + '…', keep: true, run: function () { openPanel('text'); } },
        S.variant ? { label: t('player.quality') + '…', keep: true, run: function () { openPanel('quality'); } }
          : { label: t('player.aspect') + '…', keep: true, run: function () { openPanel('aspect'); } },
        isLive() ? { label: t('player.prevChannel'), keep: true, run: function () { previousChannel(); } }
          : { label: t('btn.markSeen'), keep: true, run: function () { markSeen(); } }
      ];
      items.push({ label: (sleepAt ? t('player.sleepLeft', { m: sleepLeftMin() }) : t('player.sleep')) + '…', keep: true, run: function () { openPanel('sleep'); } });
      // Épisode : changer d'épisode, revenir à la fiche de la série
      if (S.item.seriesId) {
        if (S.list && S.list.length > 1) items.push({ label: t('player.episodes') + '…', keep: true, run: function () { openPanel('episodes'); } });
        items.push({ label: t('player.seriesPage'), keep: true, run: function () { openSeriesPage(); } });
      }
    } else if (kind === 'episodes') {
      title = t('player.episodes');
      items = S.list.map(function (ep, i) {
        var code = IPTV.ui.epCode ? IPTV.ui.epCode(ep) : '';
        var st = IPTV.watch.status(ep.id);
        return { label: (st === 'done' ? '✓ ' : '') + code + (ep.name && ep.name.indexOf(code) < 0 ? ' · ' + ep.name : ''),
          active: i === S.index, keep: true, run: function () { if (i !== S.index) playIndex(i); } };
      });
    } else if (kind === 'sleep') {
      title = t('player.sleep');
      items = [0, 10, 20, 30, 45, 60, 90, 120].map(function (m) {
        return { label: m ? fmtDur(m) : t('player.sleepOff'), active: m ? (sleepAt && Math.abs(sleepLeftMin() - m) < 1) : !sleepAt, run: function () { setSleep(m); } };
      });
    } else if (kind === 'speed') {
      title = t('player.speed');
      items = backend.speeds().map(function (r) {
        return { label: fmtSpeed(r), active: r === curSpeed, run: function () {
          if (backend.setSpeed(r)) curSpeed = r; else IPTV.ui.toast(t('player.speedNo'));
        } };
      });
    } else if (kind === 'audio') {
      title = t('player.audio');
      items = tr.audio.map(function (a) { return { label: a.label, active: a.active, run: function () { backend.setTrack('audio', a.index); } }; });
    } else if (kind === 'text') {
      title = t('player.subs');
      items = [{ label: t('player.subsOff'), active: !tr.text.some(function (x) { return x.active; }), run: function () { subsOn = false; backend.setTrack('text', -1); q('.player-subs').textContent = ''; } }]
        .concat(tr.text.map(function (s) { return { label: s.label, active: s.active, run: function () { subsOn = true; backend.setTrack('text', s.index); } }; }));
    } else if (kind === 'quality') {
      // Versions de la chaîne (la meilleure d'abord) ; le choix est mémorisé pour cette chaîne
      title = t('player.quality');
      var it0 = S.item;
      items = it0.variants.map(function (v) {
        return { label: v._label, active: v === S.variant, run: function () {
          IPTV.channels.choose(it0, v._label);
          if (v !== S.variant) { S.tried = {}; start(it0, 0, v); }
        } };
      });
      items.push({ label: t('player.aspect') + '…', active: false, keep: true, run: function () { openPanel('aspect'); } });
    } else {
      title = t('player.aspect');
      var cur = settings().aspect || 'auto';
      items = ['auto', 'fit', 'full', 'zoom'].map(function (m) {
        return { label: t('player.aspect.' + m), active: m === cur, run: function () {
          backend.aspect(m); var s = settings(); s.aspect = m; IPTV.store.set('settings', s);
        } };
      });
    }
    if (!items.length) items = [{ label: t('player.noTracks'), active: true, run: function () {} }];
    p.innerHTML = '';
    p.setAttribute('data-scroll-y', ''); // longue liste (épisodes) : défile avec le focus
    p.scrollTop = 0;
    p.appendChild(el('div.panel-title', { text: title }));
    var btns = items.map(function (it) {
      var b = el('div.panel-item' + (it.active ? '.active' : ''), { 'data-focus': true, text: it.label });
      b.addEventListener('click', function () {
        if (it.keep) { closePanel(); it.run(); return; } // ouvre un autre panneau
        it.run(); closePanel(); IPTV.ui.toast(title + ' : ' + it.label);
        if (S && osdVisible()) showOsd(backend.paused() ? 0 : 8000); // libellés de la barre à jour (vitesse, sous-titres)
      });
      p.appendChild(b);
      return b;
    });
    p.classList.add('show');
    S.panel = true;
    var act = btns.filter(function (b) { return b.classList.contains('active'); })[0] || btns[0];
    IPTV.nav.focus(act);
  }
  function closePanel() {
    q('.player-panel').classList.remove('show');
    if (S) S.panel = false;
    var f = root.querySelector('.focused');
    if (f) f.classList.remove('focused');
  }

  /* ---------- Épisode suivant ---------- */
  function hasNext() { return S && !isLive() && S.list && S.index + 1 < S.list.length; }

  function startCountdown() {
    if (!hasNext() || S.countdown) return;
    var n = 10, box = q('.player-next');
    S.countdown = true;
    var nextIt = S.list[S.index + 1];
    function render() {
      box.innerHTML = '';
      box.appendChild(el('div.next-title', { text: t('player.next', { s: n }) }));
      box.appendChild(el('div.next-name', { text: 'S' + util.pad(nextIt.season || 0) + 'E' + util.pad(nextIt.episode || 0) + ' · ' + (nextIt.name || '') }));
      box.appendChild(el('div.next-hint', {}, [el('span.next-btn', { text: 'OK : ' + t('btn.play') }), el('span.next-btn', { text: t('btn.back') + ' : ' + t('player.nextCancel') })]));
    }
    render();
    box.classList.add('show');
    countdownTimer = setInterval(function () {
      n--;
      if (n <= 0) { cancelCountdown(); playIndex(S.index + 1); } else render();
    }, 1000);
  }
  function cancelCountdown() {
    clearInterval(countdownTimer);
    if (root) q('.player-next').classList.remove('show');
    if (S) S.countdown = false;
  }

  /* ---------- Lecture ---------- */
  function onTick() {
    if (!S || isLive() || !S.started) return;
    if (osdVisible() && !S.panel) {
      // Rafraîchit la barre de temps sans reconstruire le focus
      var pos = S.seek ? S.seek.target : backend.time(), dur = backend.duration();
      var fill = q('.osd-timeline .osd-fill'), times = root.querySelectorAll('.osd-timeline .osd-time');
      if (fill && dur) fill.style.width = (pos / dur * 100) + '%';
      var knob = q('.osd-knob');
      if (knob && dur) knob.style.left = (pos / dur * 100) + '%';
      if (times.length === 2) { times[0].textContent = util.fmtTime(pos); times[1].textContent = dur ? '-' + util.fmtTime(dur - pos) : ''; }
    }
    // Certains flux n'envoient pas « fin » : on lance le compte à rebours dans les 2 dernières secondes
    var d = backend.duration();
    if (d > 30 && d - backend.time() < 2 && hasNext() && !S.countdown) startCountdown();
  }

  // Chaîne regroupée : version à lire (choix mémorisé / qualité par défaut), versions déjà essayées en échec
  function start(item, startSec, variant, isCopy) {
    if (S.item !== item || !S.tried) { S.tried = {}; S.qSel = undefined; }
    if (!isCopy) S.copyTried = {};
    S.copyTried[item.id] = true;
    S.item = item;
    S.variant = item.variants ? (variant || IPTV.channels.pick(item)) : null;
    if (S.variant) S.tried[S.variant.id] = true;
    S.started = false;
    if (S.seek) { clearTimeout(S.seek.commitT); clearTimeout(S.seek.resumeT); clearTimeout(S.seek.thumbT); if (S.seek.thumbs) thumbs().stop(); S.seek = null; }
    S.onBar = false;
    S.qMode = false;
    S.ctrl = -1; // nouvel épisode : la barre repart fermée (ses boutons changent)
    q('.player-error').classList.remove('show');
    q('.player-subs').textContent = '';
    q('.player-spinner').classList.add('show');
    if (item.kind === 'live') {
      var last = IPTV.watch.lastChannel();
      if (last && last !== item.id && IPTV.catalog.byId(last) !== item) IPTV.watch.setPrevChannel(last);
      IPTV.watch.setLastChannel(item.id);
    }
    if (item.kind === 'episode') IPTV.newcontent.onEpisodeStarted(item.seriesId, item.season, item.id);
    var playing = S.variant;
    S.url = (playing || item).url;
    backend.open(S.url, {
      onReady: function () {
        if (!S || S.item !== item || S.variant !== playing) return;
        S.started = true;
        q('.player-spinner').classList.remove('show');
        backend.aspect(settings().aspect || 'auto');
        if (!subsOn) backend.setTrack('text', -1);
        if (curSpeed !== 1 && !isLive()) backend.setSpeed(curSpeed);
        showOsd();
      },
      onBuffering: function (b) { if (root) q('.player-spinner').classList.toggle('show', b); },
      onEnd: function () {
        if (!S) return;
        saveProgress();
        if (hasNext()) startCountdown(); else if (!isLive()) close();
      },
      onError: function (msg) {
        if (!S || S.item !== item || S.variant !== playing) return;
        // Version en panne : on essaie automatiquement une autre qualité de la même chaîne
        if (playing) {
          var other = item.variants.filter(function (v) { return !S.tried[v.id]; })[0];
          if (other) {
            IPTV.ui.toast(t('player.qualityFallback', { from: playing._label, to: other._label }), 4000);
            S.qSel = undefined; // la sélection suit la version en cours
            start(item, 0, other);
            return;
          }
        }
        // Film / épisode en panne chez le fournisseur : on essaie une autre copie (ex. « FR » → « MULTI »)
        otherCopy(item).then(function (copy) {
          if (!S || S.item !== item) return;
          if (copy) {
            IPTV.ui.toast(t('player.copyFallback'), 4000);
            start(copy, startSec || 0, null, true);
            return;
          }
          q('.player-spinner').classList.remove('show');
          var e = q('.player-error');
          // Fichier vide / pas une vidéo chez le fournisseur (ExoPlayer, AVPlay) : message clair plutôt que le code
          e.textContent = /PARSING_CONTAINER|UNSUPPORTED_CONTAINER|NOT_SUPPORTED_FORMAT|UnrecognizedInputFormat/i.test(String(msg)) ? t('player.providerEmpty') : t('player.error', { msg: msg });
          e.classList.add('show');
        });
      },
      onSubtitle: function (text) { if (root) q('.player-subs').innerHTML = String(text || '').replace(/</g, '&lt;').replace(/\n/g, '<br>'); }
    }, startSec || 0);
    showOsd(0);
  }

  // Autre copie pas encore essayée : même film, ou même épisode (saison, numéro) d'une autre copie de la série
  function otherCopy(item) {
    var C = IPTV.catalog, tried = S.copyTried || {};
    if (item.kind === 'movie') return Promise.resolve(C.copies(item).filter(function (x) { return !tried[x.id]; })[0] || null);
    if (item.kind !== 'episode') return Promise.resolve(null);
    var series = C.copies(C.byId(item.seriesId));
    function next(i) {
      if (i >= series.length) return Promise.resolve(null);
      return C.seriesInfo(series[i].id).then(function (info) {
        var found = null;
        (info.seasons || []).forEach(function (se) {
          (se.episodes || []).forEach(function (e) {
            if (!found && !tried[e.id] && +e.season === +item.season && +e.episode === +item.episode) found = e;
          });
        });
        return found || next(i + 1);
      }, function () { return next(i + 1); });
    }
    return next(0);
  }

  function playIndex(i) {
    if (!S.list || i < 0 || i >= S.list.length) return;
    saveProgress();
    cancelCountdown();
    S.index = i;
    var it = S.list[i];
    start(it, isLive() ? 0 : IPTV.watch.resumePos(it.id));
  }

  // Quitte la lecture et ouvre la fiche de la série (saisons, épisodes)
  function openSeriesPage() {
    var sid = S && S.item && S.item.seriesId;
    close();
    if (sid) IPTV.ui.show('detail', { id: sid });
  }

  /* ---------- Marquer comme vu (touche BLEUE, film/épisode) ---------- */
  function markSeen() {
    var it = S.item, dur = backend.duration() || it.dur || 0;
    if (dur > 0) IPTV.watch.setProgress(it.id, dur, dur);
    IPTV.watch.mark(it.id, true, { kind: it.kind, seriesId: it.seriesId, season: it.season, episode: it.episode, name: it.name });
    IPTV.ui.toast(t('toast.markedSeen'));
    // Épisode : on propose directement le suivant ; film : on quitte
    if (hasNext()) { backend.pause(); startCountdown(); } else close();
  }

  /* ---------- Zapping ---------- */
  function zap(delta) {
    if (!S.list || !S.list.length) return;
    var i = (S.index + delta + S.list.length) % S.list.length;
    playIndex(i);
  }
  function numberInput(d) {
    var box = q('.player-num');
    S.num = (S.num || '') + d;
    box.textContent = S.num;
    box.classList.add('show');
    clearTimeout(numTimer);
    numTimer = setTimeout(function () {
      var n = parseInt(S.num, 10);
      S.num = '';
      box.classList.remove('show');
      for (var i = 0; i < S.list.length; i++) if (S.list[i].num === n) { playIndex(i); return; }
      IPTV.ui.toast(t('player.noChannel', { n: n }));
    }, S.num.length >= 3 ? 300 : 1800);
  }
  function previousChannel() {
    var prev = IPTV.watch.prevChannel();
    // L'id mémorisé peut être celui d'une version : byId renvoie la chaîne affichée (groupe)
    var it = prev && IPTV.catalog.byId(prev);
    if (!it) return;
    var i = S.list.indexOf(it);
    if (i < 0) { S.list.push(it); i = S.list.length - 1; }
    playIndex(i);
  }

  /* ---------- Qualité en direct (rangée de l'OSD) ----------
   * OK ouvre le choix (même si le bandeau est déjà affiché après un zapping) ; pendant le choix,
   * ◀ ▶ changent de qualité et ▲ ▼ ne zappent plus ; OK valide, Retour annule. */
  function qualityKey(code) {
    var K = IPTV.nav.KEYS, vs = S.item.variants;
    if (!S.qMode || !osdVisible()) { S.qMode = true; S.qSel = vs.indexOf(S.variant); showOsd(8000); return; }
    if (code === K.LEFT || code === K.RIGHT) {
      S.qSel = Math.max(0, Math.min(vs.length - 1, S.qSel + (code === K.RIGHT ? 1 : -1)));
      showOsd(8000);
      return;
    }
    var v = vs[S.qSel];
    if (!v || v === S.variant) { hideOsd(); return; }
    IPTV.channels.choose(S.item, v._label); // mémorisé pour cette chaîne
    S.tried = {};
    IPTV.ui.toast(t('player.quality') + ' : ' + v._label);
    start(S.item, 0, v);
  }

  /* ---------- Touches ---------- */
  function onKey(code, e) {
    var K = IPTV.nav.KEYS;
    if (S.panel) {
      if (code === K.BACK) { closePanel(); return true; }
      return false; // flèches/OK gérés par la navigation spatiale
    }
    if (sleepWarned && code === K.ENTER) { setSleep(0); IPTV.ui.toast(t('player.sleepCancel')); return true; }
    if (S.countdown) {
      if (code === K.ENTER) { cancelCountdown(); playIndex(S.index + 1); return true; }
      if (code === K.BACK) { cancelCountdown(); if (backend.duration() - backend.time() < 3) close(); return true; }
    }
    // OK : action au relâchement (court) ; appui long = menu Options (télécommandes sans touches de couleur)
    if (code === K.ENTER) {
      if (e && e.repeat) return true;
      if (!S.okTimer) {
        S.okLong = false;
        S.okTimer = setTimeout(function () {
          if (!S) return;
          S.okTimer = null; S.okLong = true;
          openPanel('menu');
        }, IPTV.nav.longPress.ms);
      }
      return true;
    }
    if (code === K.RED) { openPanel('audio'); return true; }
    if (code === K.GREEN) { openPanel('text'); return true; }
    if (code === K.YELLOW) { openPanel(S.variant ? 'quality' : 'aspect'); return true; }
    if (code === K.INFO) { osdVisible() ? hideOsd() : showOsd(); return true; }
    if (code === K.STOP) { close(); return true; }
    if (isLive()) {
      if (S.qMode && osdVisible()) {
        if (code === K.LEFT || code === K.RIGHT) { qualityKey(code); return true; }
        if (code === K.UP || code === K.DOWN) { showOsd(8000); return true; }
      }
      if (code === K.CH_UP || code === K.UP) { zap(1); return true; }
      if (code === K.CH_DOWN || code === K.DOWN) { zap(-1); return true; }
      if (code === K.BLUE || code === K.PRECH) { previousChannel(); return true; }
      if (code >= 48 && code <= 57) { numberInput(String(code - 48)); return true; }
      // Direct : ◀ ▶ = volume (qualité : appui long sur OK → menu Options)
      if (code === K.LEFT || code === K.RIGHT) { volumeStep(code === K.RIGHT ? 1 : -1); return true; }
    } else {
      /* Façon Prime Video. Bandeau caché : ▲ ▼ = volume, ◀ ▶ = ouvre la barre de progression et avance / recule.
       * Bandeau affiché : zone « barre » (◀ ▶ déplacent le curseur, ▼ vers les boutons) ou zone « boutons »
       * (◀ ▶ changent de bouton, ▲ remonte sur la barre). */
      var shown = osdVisible();
      if (shown && S.ctrl >= 0) {
        var n = controls().length;
        if (code === K.LEFT || code === K.RIGHT) { S.ctrl = (S.ctrl + (code === K.RIGHT ? 1 : n - 1)) % n; showOsd(8000); return true; }
        if (code === K.UP) { S.ctrl = -1; S.onBar = true; showOsd(8000); return true; }
        if (code === K.DOWN) { showOsd(8000); return true; }
      }
      if (code === K.RIGHT || code === K.FF || code === K.LEFT || code === K.RW) {
        S.onBar = true; S.ctrl = -1;
        seekBarStep(code === K.RIGHT || code === K.FF ? 1 : -1);
        return true;
      }
      if (shown && S.onBar) {
        if (code === K.DOWN) { if (S.seek) seekCommit(false); S.onBar = false; S.ctrl = ctrlIndex('play'); showOsd(8000); return true; }
        if (code === K.UP) { showOsd(8000); return true; }
      }
      if (!shown && (code === K.UP || code === K.DOWN)) { volumeStep(code === K.UP ? 1 : -1); return true; }
      if (code === K.PLAYPAUSE || code === K.PLAY || code === K.PAUSE) {
        if (code === K.PLAY) backend.play();
        else if (code === K.PAUSE) backend.pause();
        else togglePause();
        saveProgress();
        showOsd(backend.paused() ? 0 : 3000);
        return true;
      }
      if (code === K.BLUE) { markSeen(); return true; }
      if (code === K.CH_UP && hasNext()) { playIndex(S.index + 1); return true; }
      if (code === K.CH_DOWN && S.list && S.index > 0) { playIndex(S.index - 1); return true; }
    }
    if (code === K.BACK) {
      if (S.seek) { seekCancel(); return true; } // annule le déplacement sur la barre
      if (osdVisible()) { hideOsd(); return true; }
      close(); return true;
    }
    return true; // le lecteur capture toutes les touches
  }

  /* ---------- Barre de progression (façon Prime Video) ----------
   * ◀ ▶ déplacent un curseur ; appuis rapprochés ou touche maintenue = sauts de plus en plus grands
   * (10 s, 30 s, 1 min, 2 min, 5 min). La vidéo se met en pause ; 0,7 s sans appui : un seul chargement à
   * l'endroit visé, son image s'affiche ; reprise 3 s plus tard, ou tout de suite avec OK.
   * Une seule connexion à la fois (comptes IPTV) : pas de miniatures séparées. */
  var SEEK_STEPS = [10, 10, 10, 30, 30, 60, 60, 120, 120, 300];
  // Miniatures (coquille Android) : le lecteur lâche sa connexion pendant la recherche, les images sont lues une à une
  // Désactivé (06/12/2026) : chez ce fournisseur, une image met 10 à 17 s à sortir (pas de planche de miniatures,
  // une seule connexion) ; sans affichage instantané la fonction n'a pas d'intérêt. Code gardé pour un autre fournisseur.
  var THUMBS_ON = false;
  function thumbs() { return THUMBS_ON && window.webapis && webapis.avplay && webapis.avplay.thumbs; }
  var thumbSeq = 0;
  window.__avthumb = function (id, data) {
    var k = S && S.seek;
    if (!k || !k.thumbs || id !== k.thumbId || !data) return;
    k.img = data;
    var im = q('.osd-bubble img');
    if (im) { im.src = data; im.classList.add('ok'); }
  };
  function seekBarStep(dir) {
    var now = Date.now(), k = S.seek, TH = thumbs();
    if (!k) {
      k = S.seek = { from: backend.time(), target: backend.time(), wasPaused: backend.paused(), n: 0, last: 0, dir: dir, thumbs: !!(TH && S.url) };
      if (k.thumbs) { TH.hold(); TH.start(S.url); } else backend.pause();
    }
    clearTimeout(k.commitT); clearTimeout(k.resumeT); clearTimeout(k.thumbT);
    k.n = (now - k.last < 600 && k.dir === dir) ? k.n + 1 : 0;
    k.last = now; k.dir = dir;
    var d = backend.duration();
    k.target = Math.max(0, Math.min(d ? d - 3 : 1e9, k.target + dir * SEEK_STEPS[Math.min(k.n, SEEK_STEPS.length - 1)]));
    showOsd(0);
    if (k.thumbs) {
      // Image demandée dès qu'on s'arrête un instant ; lecture à cet endroit avec OK (ou seule après 6 s)
      k.thumbT = setTimeout(function () { k.thumbId = ++thumbSeq; thumbs().get(k.target, k.thumbId); }, 250);
      // Reprise seule si rien ne bouge pendant 20 s (le temps que l'image arrive) ; OK reprend tout de suite
      k.commitT = setTimeout(function () { seekCommit(true); }, 20000);
    } else k.commitT = setTimeout(function () { seekCommit(false); }, 700);
  }
  function seekCommit(playNow) {
    var k = S && S.seek;
    if (!k) return;
    clearTimeout(k.commitT); clearTimeout(k.resumeT); clearTimeout(k.thumbT);
    if (k.thumbs) {
      S.seek = null;
      thumbs().stop(); thumbs().resume(k.target);
      if (k.wasPaused && !playNow) backend.pause();
      setTimeout(saveProgress, 2000);
      showOsd(4000);
      return;
    }
    if (Math.abs(backend.time() - k.target) > 1) backend.seek(k.target);
    function resume() {
      if (!S || S.seek !== k) return;
      S.seek = null;
      if (!k.wasPaused || playNow) backend.play();
      saveProgress();
      showOsd(6000);
    }
    if (playNow) resume(); else { showOsd(0); k.resumeT = setTimeout(resume, 3000); }
  }
  function seekCancel() {
    var k = S && S.seek;
    if (!k) return;
    clearTimeout(k.commitT); clearTimeout(k.resumeT); clearTimeout(k.thumbT);
    S.seek = null;
    if (k.thumbs) { thumbs().stop(); thumbs().resume(k.from); if (k.wasPaused) backend.pause(); showOsd(4000); return; }
    if (Math.abs(backend.time() - k.from) > 1) backend.seek(k.from);
    if (!k.wasPaused) backend.play();
    showOsd(4000);
  }

  /* ---------- Volume (▲ ▼) : coquille Android (Chromecast), TV Samsung, sinon la vidéo du banc ---------- */
  var volTimer = null;
  function volumeStep(dir) {
    var lvl = null;
    try {
      if (window.AndroidApp && AndroidApp.volume) lvl = AndroidApp.volume(dir);
      else if (window.tizen && tizen.tvaudiocontrol) {
        if (dir > 0) tizen.tvaudiocontrol.setVolumeUp(); else tizen.tvaudiocontrol.setVolumeDown();
        lvl = tizen.tvaudiocontrol.getVolume();
      } else {
        var v = document.querySelector('#av-video');
        if (v) { v.volume = Math.max(0, Math.min(1, Math.round(v.volume * 100 + dir * 5) / 100)); lvl = Math.round(v.volume * 100); }
      }
    } catch (e) { console.warn('[player] volume', e); }
    var box = q('.player-vol');
    if (lvl === null || lvl < 0) { IPTV.ui.toast(t('player.volRemote')); return; }
    box.innerHTML = '';
    box.appendChild(el('div.vol-icon', { text: lvl === 0 ? '🔇' : '🔊' }));
    box.appendChild(el('div.vol-bar', {}, el('div.vol-fill', { style: { height: lvl + '%' } })));
    box.appendChild(el('div.vol-num', { text: String(lvl) }));
    box.classList.add('show');
    clearTimeout(volTimer);
    volTimer = setTimeout(function () { if (root) box.classList.remove('show'); }, 1800);
  }

  function togglePause() { if (backend.paused()) backend.play(); else backend.pause(); }

  // Relâchement de OK : action courte (pause / bandeau / qualité) si l'appui long n'a pas ouvert le menu
  function onOkUp() {
    var K = IPTV.nav.KEYS;
    if (S.okTimer) {
      clearTimeout(S.okTimer); S.okTimer = null;
      if (S.panel) return false;
      if (isLive()) { if (S.variant) qualityKey(K.ENTER); else showOsd(); }
      else if (S.seek) seekCommit(true); // barre : OK = lecture à l'endroit choisi
      else if (S.ctrl >= 0 && osdVisible()) {
        // Bouton choisi dans la barre
        controls()[S.ctrl].run();
        if (S && !S.panel) showOsd(backend.paused() ? 0 : 8000);
      } else if (osdVisible() && S.onBar) {
        // OK sur la barre sans déplacement : pause / lecture
        togglePause(); saveProgress();
        showOsd(backend.paused() ? 0 : 6000);
      } else {
        // Bandeau caché : OK l'affiche, curseur sur la barre de progression
        S.onBar = true; S.ctrl = -1;
        showOsd(6000);
      }
      return true;
    }
    if (S.okLong) { S.okLong = false; return true; } // relâchement après l'ouverture du menu
    return false; // panneau ouvert : la navigation active l'élément
  }

  function close() {
    if (!S) return;
    clearTimeout(S.okTimer);
    if (S.seek && S.seek.thumbs) thumbs().stop();
    saveProgress();
    cancelCountdown();
    if (curSpeed !== 1) { backend.setSpeed(1); curSpeed = 1; } // vitesse normale au prochain lancement
    clearInterval(saveTimer); clearInterval(tickTimer); clearTimeout(hideTimer); clearTimeout(numTimer);
    backend.close();
    var item = S.item;
    S = null;
    root.classList.remove('show');
    document.body.classList.remove('playing');
    closePanel();
    hideOsd();
    if (layer) { IPTV.nav.pop(); layer = null; }
    IPTV.bus.emit('player:closed', item);
  }

  var player = {};

  /**
   * Lance la lecture.
   * opts.list  : liste pour zapping (chaînes) ou enchaînement (épisodes) ; opts.index : position de item dans la liste.
   * opts.resume: position en secondes (défaut : reprise automatique depuis l'historique ; 0 pour forcer le début).
   * opts.seriesName : titre de la série (affichage épisodes).
   */
  player.play = function (item, opts) {
    opts = opts || {};
    ensureMounted();
    if (S) { saveProgress(); cancelCountdown(); }
    var list = opts.list || [item];
    var index = opts.index !== undefined ? opts.index : list.map(function (x) { return x.id; }).indexOf(item.id);
    if (index < 0) { list = [item]; index = 0; }
    S = { item: item, list: list, index: index, seriesName: opts.seriesName || '', ctrl: -1 };
    root.classList.add('show');
    document.body.classList.add('playing');
    if (!layer) {
      layer = { root: root, onKey: function (code, e) { return S ? onKey(code, e) : false; }, onKeyUp: function (code) { return S ? onOkUp() : false; },
        onBack: function () { return S ? onKey(IPTV.nav.KEYS.BACK) : false; } };
      IPTV.nav.push(layer);
    }
    var resume = opts.resume !== undefined ? opts.resume : (item.kind === 'live' ? 0 : IPTV.watch.resumePos(item.id));
    start(item, resume);
    clearInterval(saveTimer); clearInterval(tickTimer);
    saveTimer = setInterval(saveProgress, 10000);
    tickTimer = setInterval(onTick, 1000);
  };

  player.stop = close;
  player.isOpen = function () { return !!S; };
  player.current = function () { return S ? S.item : null; };

  IPTV.player = player;
})(window.IPTV);


/* ---- app.js ---- */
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

