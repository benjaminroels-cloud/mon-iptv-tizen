/* IPTV 1.2.74 — généré par build.js, ne pas éditer */
window.IPTV = window.IPTV || {};
IPTV.VERSION = "1.2.74";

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
  var SCHEMA_VERSION = 4;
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
    },
    3: function () {
      // Club de foot favori du profil (id ESPN) : Paris Saint-Germain pour « Ben » et « Liham », les autres goûts ne bougent pas
      var list = store.get('profiles', []) || [];
      list.forEach(function (p) {
        if (p.club === undefined && /^\s*(ben|liham)\s*$/i.test(String(p.name || ''))) p.club = '160';
      });
      store.set('profiles', list);
    },
    4: function () {
      // Équipe nationale favorite (id ESPN) : France (478) pour « Ben » et « Liham »
      var list = store.get('profiles', []) || [];
      list.forEach(function (p) {
        if (p.nation === undefined && /^\s*(ben|liham)\s*$/i.test(String(p.name || ''))) p.nation = '478';
      });
      store.set('profiles', list);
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
    'club.label': 'Club de foot favori',
    'club.none': 'Aucun',
    'club.labelNation': 'Équipe nationale favorite',
    'club.pick': 'Club de foot favori',
    'club.search': 'Rechercher un club…',
    'club.searchHint': 'Recherche : {q} (OK pour chercher autre chose)',
    'club.empty': 'Aucun club trouvé',
    'match.live': 'EN DIRECT',
    'match.postponed': 'Reporté',
    'match.finished': 'Terminé',
    'match.today': 'MATCH DU JOUR',
    'match.countdown': 'Coup d\'envoi dans {t}',
    'match.kickoff': 'Coup d\'envoi imminent',
    'match.watch': 'Regarder sur {ch}',
    'match.noChannel': 'Chaîne non trouvée',
    'match.guide': 'Guide TV à {time}',
    'match.plannedOn': 'Chaîne prévue : {ch}',
    'match.broadcaster': 'Diffuseur : {ch}',
    'match.home': 'À domicile',
    'match.away': 'À l\'extérieur',
    'match.venue': 'Stade : {v}',
    'match.close': 'Fermer',
    'match.pickChannel': 'Sur quelle chaîne ?',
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
      type: o.type === 'kid' ? 'kid' : 'adult', pin: o.pin || null, likes: Array.isArray(o.likes) ? o.likes.slice() : [], club: o.club ? String(o.club) : null, nation: o.nation ? String(o.nation) : null,
      created: Date.now() };
    var list = all(); list.push(p); save(list);
    IPTV.bus.emit('profiles:changed');
    return p;
  };

  profiles.update = function (id, patch) {
    var list = all().map(function (p) {
      if (p.id !== id) return p;
      ['name', 'avatar', 'type', 'pin', 'likes', 'club', 'nation'].forEach(function (k) { if (patch[k] !== undefined) p[k] = patch[k]; });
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
  // Club de foot favori (id ESPN, null = aucun) du profil courant ou donné
  profiles.club = function (id) {
    var p = id ? profiles.get(id) : profiles.current();
    return p && p.club ? String(p.club) : null;
  };
  // Équipe nationale favorite (id ESPN, null = aucune)
  profiles.nation = function (id) {
    var p = id ? profiles.get(id) : profiles.current();
    return p && p.nation ? String(p.nation) : null;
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


/* ---- data/clubs.js ---- */
(function (IPTV) {
  'use strict';
  // Clubs de foot (identifiants ESPN). Généré par un script : [id, nom, abréviation, championnat].
  // Le logo se déduit de l'id (voir IPTV.football.logo).
  IPTV.clubs = [
    [172,"AJ Auxerre","AUX","Ligue 1"],
    [174,"AS Monaco","MON","Ligue 1"],
    [7868,"Angers","ANG","Ligue 1"],
    [6997,"Brest","BRE","Ligue 1"],
    [3236,"Le Havre AC","HAC","Ligue 1"],
    [2697,"Le Mans","MNS","Ligue 1"],
    [175,"Lens","RCL","Ligue 1"],
    [166,"Lille","LILL","Ligue 1"],
    [273,"Lorient","LOR","Ligue 1"],
    [167,"Lyon","LYON","Ligue 1"],
    [176,"Marseille","OLM","Ligue 1"],
    [2502,"Nice","NICE","Ligue 1"],
    [6851,"Paris FC","PAR","Ligue 1"],
    [160,"Paris Saint-Germain","PSG","Ligue 1"],
    [169,"Stade Rennais","REN","Ligue 1"],
    [180,"Strasbourg","STR","Ligue 1"],
    [179,"Toulouse","TOU","Ligue 1"],
    [170,"Troyes","TRY","Ligue 1"],
    [3267,"AS Nancy Lorraine","ASNL","Ligue 2"],
    [18066,"Annecy","ANN","Ligue 2"],
    [7869,"Boulogne","BOU","Ligue 2"],
    [3171,"Clermont Foot","CLE","Ligue 2"],
    [3170,"Dijon FCO","DIJO","Ligue 2"],
    [7732,"Dunkerque","DUN","Ligue 2"],
    [6994,"Grenoble","GRE","Ligue 2"],
    [171,"Guingamp","EAG","Ligue 2"],
    [177,"Metz","METZ","Ligue 2"],
    [274,"Montpellier","MON","Ligue 2"],
    [165,"Nantes","NAN","Ligue 2"],
    [10678,"Pau","PAU","Ligue 2"],
    [11884,"Red Star FC 93","RSFC","Ligue 2"],
    [7719,"Rodez Aveyron","AVE","Ligue 2"],
    [178,"Saint-Étienne","ASSE","Ligue 2"],
    [272,"Sochaux","SOC","Ligue 2"],
    [3266,"Stade Laval","SLFC","Ligue 2"],
    [3243,"Stade de Reims","REIM","Ligue 2"],
    [349,"AFC Bournemouth","BOU","Premier League"],
    [359,"Arsenal","ARS","Premier League"],
    [362,"Aston Villa","AVL","Premier League"],
    [337,"Brentford","BRE","Premier League"],
    [331,"Brighton & Hove Albion","BHA","Premier League"],
    [363,"Chelsea","CHE","Premier League"],
    [388,"Coventry City","COV","Premier League"],
    [384,"Crystal Palace","CRY","Premier League"],
    [368,"Everton","EVE","Premier League"],
    [370,"Fulham","FUL","Premier League"],
    [306,"Hull City","HUL","Premier League"],
    [373,"Ipswich Town","IPS","Premier League"],
    [357,"Leeds United","LEE","Premier League"],
    [364,"Liverpool","LIV","Premier League"],
    [382,"Manchester City","MNC","Premier League"],
    [360,"Manchester United","MAN","Premier League"],
    [361,"Newcastle United","NEW","Premier League"],
    [393,"Nottingham Forest","NFO","Premier League"],
    [366,"Sunderland","SUN","Premier League"],
    [367,"Tottenham Hotspur","TOT","Premier League"],
    [96,"Alavés","ALA","LaLiga"],
    [93,"Athletic Club","ATH","LaLiga"],
    [1068,"Atlético Madrid","ATM","LaLiga"],
    [83,"Barcelona","BAR","LaLiga"],
    [85,"Celta Vigo","CEL","LaLiga"],
    [90,"Deportivo","DEP","LaLiga"],
    [3751,"Elche","ELC","LaLiga"],
    [88,"Espanyol","ESP","LaLiga"],
    [2922,"Getafe","GET","LaLiga"],
    [1538,"Levante","LEV","LaLiga"],
    [99,"Málaga","MCF","LaLiga"],
    [97,"Osasuna","OSA","LaLiga"],
    [87,"Racing Santander","RAC","LaLiga"],
    [101,"Rayo Vallecano","RAY","LaLiga"],
    [244,"Real Betis","BET","LaLiga"],
    [86,"Real Madrid","RMA","LaLiga"],
    [89,"Real Sociedad","RSO","LaLiga"],
    [243,"Sevilla","SEV","LaLiga"],
    [94,"Valencia","VAL","LaLiga"],
    [102,"Villarreal","VIL","LaLiga"],
    [103,"AC Milan","MIL","Serie A"],
    [104,"AS Roma","ROMA","Serie A"],
    [105,"Atalanta","ATA","Serie A"],
    [107,"Bologna","BOL","Serie A"],
    [2925,"Cagliari","CAG","Serie A"],
    [2572,"Como","COMO","Serie A"],
    [109,"Fiorentina","FIO","Serie A"],
    [4057,"Frosinone","FRO","Serie A"],
    [3263,"Genoa","GEN","Serie A"],
    [110,"Internazionale","INT","Serie A"],
    [111,"Juventus","JUV","Serie A"],
    [112,"Lazio","LAZ","Serie A"],
    [113,"Lecce","LEC","Serie A"],
    [4007,"Monza","MON","Serie A"],
    [114,"Napoli","NAP","Serie A"],
    [115,"Parma","PAR","Serie A"],
    [3997,"Sassuolo","SAS","Serie A"],
    [239,"Torino","TOR","Serie A"],
    [118,"Udinese","UDI","Serie A"],
    [17530,"Venezia","VEN","Serie A"],
    [598,"1. FC Union Berlin","FCU","Bundesliga"],
    [131,"Bayer Leverkusen","B04","Bundesliga"],
    [132,"Bayern Munich","MUN","Bundesliga"],
    [124,"Borussia Dortmund","DOR","Bundesliga"],
    [268,"Borussia Mönchengladbach","BMG","Bundesliga"],
    [125,"Eintracht Frankfurt","SGE","Bundesliga"],
    [3841,"FC Augsburg","FCA","Bundesliga"],
    [122,"FC Cologne","KOE","Bundesliga"],
    [127,"Hamburg SV","HSV","Bundesliga"],
    [2950,"Mainz","M05","Bundesliga"],
    [11420,"RB Leipzig","RBL","Bundesliga"],
    [126,"SC Freiburg","SCF","Bundesliga"],
    [3307,"SC Paderborn 07","SCP","Bundesliga"],
    [10388,"SV Elversberg","ELV","Bundesliga"],
    [133,"Schalke 04","S04","Bundesliga"],
    [7911,"TSG Hoffenheim","TSG","Bundesliga"],
    [134,"VfB Stuttgart","VFB","Bundesliga"],
    [137,"Werder Bremen","SVW","Bundesliga"],
    [441,"Anderlecht","AND","Jupiler Pro League"],
    [17544,"Antwerp","ANT","Jupiler Pro League"],
    [3610,"Cercle Brugge KSV","CBK","Jupiler Pro League"],
    [570,"Club Brugge","BRU","Jupiler Pro League"],
    [3611,"KAA Gent","GENT","Jupiler Pro League"],
    [5786,"KV Kortrijk","KVK","Jupiler Pro League"],
    [7879,"KV Mechelen","KVM","Jupiler Pro League"],
    [606,"KVC Westerlo","KVCW","Jupiler Pro League"],
    [22269,"Lommel SK","LOM","Jupiler Pro League"],
    [5579,"OH Leuven","OHL","Jupiler Pro League"],
    [131235,"RAAL La Louvière","RLL","Jupiler Pro League"],
    [938,"Racing Genk","GENK","Jupiler Pro League"],
    [3616,"Royal Charleroi SC","CHA","Jupiler Pro League"],
    [936,"Sint-Truidense","STVV","Jupiler Pro League"],
    [559,"Standard Liege","STL","Jupiler Pro League"],
    [5807,"Union St.-Gilloise","USG","Jupiler Pro League"],
    [13450,"Waasland-Beveren","WAA","Jupiler Pro League"],
    [4691,"Zulte-Waregem","ZUL","Jupiler Pro League"],
    [2726,"ADO Den Haag","ADO","Eredivisie"],
    [140,"AZ Alkmaar","AZ","Eredivisie"],
    [139,"Ajax Amsterdam","AJA","Eredivisie"],
    [2566,"Excelsior","EXC","Eredivisie"],
    [145,"FC Groningen","GRO","Eredivisie"],
    [152,"FC Twente","TWE","Eredivisie"],
    [153,"FC Utrecht","UTR","Eredivisie"],
    [142,"Feyenoord Rotterdam","FEY","Eredivisie"],
    [143,"Fortuna Sittard","FOR","Eredivisie"],
    [3706,"Go Ahead Eagles","GAE","Eredivisie"],
    [146,"Heerenveen","HEE","Eredivisie"],
    [147,"NEC Nijmegen","NEC","Eredivisie"],
    [2565,"PEC Zwolle","PEC","Eredivisie"],
    [148,"PSV Eindhoven","PSV","Eredivisie"],
    [3736,"SC Cambuur","CAM","Eredivisie"],
    [151,"Sparta Rotterdam","SPA","Eredivisie"],
    [3735,"Telstar","TEL","Eredivisie"],
    [156,"Willem II","WIL","Eredivisie"],
    [21607,"Académico de Viseu","ACV","Liga Portugal"],
    [21613,"Alverca","ALV","Liga Portugal"],
    [15784,"Arouca","FCA","Liga Portugal"],
    [1929,"Benfica","SLB","Liga Portugal"],
    [2994,"Braga","SCB","Liga Portugal"],
    [3472,"C.D. Nacional","CDN","Liga Portugal"],
    [21581,"Casa Pia","CPAC","Liga Portugal"],
    [12216,"Estoril","EPF","Liga Portugal"],
    [21610,"Estrela","EST","Liga Portugal"],
    [12698,"FC Famalicao","FCF","Liga Portugal"],
    [437,"FC Porto","FCP","Liga Portugal"],
    [3699,"Gil Vicente","GVFC","Liga Portugal"],
    [552,"Maritimo","MAR","Liga Portugal"],
    [3696,"Moreirense","MFC","Liga Portugal"],
    [3822,"Rio Ave","RAFC","Liga Portugal"],
    [12215,"Santa Clara","CDSC","Liga Portugal"],
    [2250,"Sporting CP","SCP","Liga Portugal"],
    [5309,"Vitória de Guimaraes","VSC","Liga Portugal"],
    [9078,"Alanyaspor","ALA","Süper Lig"],
    [132335,"Amed SFK","AMED","Süper Lig"],
    [1895,"Besiktas","BES","Süper Lig"],
    [7656,"Caykur Rizespor","CAY","Süper Lig"],
    [19267,"Erzurum BB","ERZ","Süper Lig"],
    [20729,"Eyupspor","EYU","Süper Lig"],
    [436,"Fenerbahce","FEN","Süper Lig"],
    [432,"Galatasaray","GAL","Süper Lig"],
    [20070,"Gaziantep FK","GAZ","Süper Lig"],
    [996,"Genclerbirligi","GEN","Süper Lig"],
    [789,"Goztepe","GOZ","Süper Lig"],
    [7914,"Istanbul Basaksehir","IBFK","Süper Lig"],
    [6870,"Kasimpasa","KAS","Süper Lig"],
    [995,"Kocaelispor","KOC","Süper Lig"],
    [7648,"Konyaspor","KNY","Süper Lig"],
    [11429,"Samsunspor","SAM","Süper Lig"],
    [997,"Trabzonspor","TRAB","Süper Lig"],
    [132334,"Çorum FK","COR","Süper Lig"],
    [263,"Aberdeen","ABE","Scottish Premiership"],
    [256,"Celtic","CEL","Scottish Premiership"],
    [261,"Dundee","DUN","Scottish Premiership"],
    [264,"Dundee United","DUN","Scottish Premiership"],
    [254,"Falkirk","FALK","Scottish Premiership"],
    [262,"Heart of Midlothian","HOM","Scottish Premiership"],
    [258,"Hibernian","HIBS","Scottish Premiership"],
    [260,"Kilmarnock","KIL","Scottish Premiership"],
    [266,"Motherwell","MOT","Scottish Premiership"],
    [257,"Rangers","RAN","Scottish Premiership"],
    [267,"St Johnstone","STJ","Scottish Premiership"],
    [250,"St Mirren","STM","Scottish Premiership"]
  ];
})(window.IPTV);


/* ---- data/nations.js ---- */
(function (IPTV) {
  'use strict';
  // Équipes nationales (identifiants ESPN) : [id, nom, abréviation, groupe]. Généré par un script.
  IPTV.nations = [
    [585,"Albania","ALB","Équipes nationales"],
    [624,"Algeria","ALG","Équipes nationales"],
    [587,"Andorra","AND","Équipes nationales"],
    [202,"Argentina","ARG","Équipes nationales"],
    [579,"Armenia","ARM","Équipes nationales"],
    [628,"Australia","AUS","Équipes nationales"],
    [474,"Austria","AUT","Équipes nationales"],
    [581,"Azerbaijan","AZE","Équipes nationales"],
    [583,"Belarus","BLR","Équipes nationales"],
    [459,"Belgium","BEL","Équipes nationales"],
    [452,"Bosnia-Herzegovina","BIH","Équipes nationales"],
    [205,"Brazil","BRA","Équipes nationales"],
    [462,"Bulgaria","BUL","Équipes nationales"],
    [206,"Canada","CAN","Équipes nationales"],
    [2597,"Cape Verde","CPV","Équipes nationales"],
    [208,"Colombia","COL","Équipes nationales"],
    [2850,"Congo DR","COD","Équipes nationales"],
    [477,"Croatia","CRO","Équipes nationales"],
    [11678,"Curaçao","CUW","Équipes nationales"],
    [445,"Cyprus","CYP","Équipes nationales"],
    [450,"Czechia","CZE","Équipes nationales"],
    [479,"Denmark","DEN","Équipes nationales"],
    [209,"Ecuador","ECU","Équipes nationales"],
    [2620,"Egypt","EGY","Équipes nationales"],
    [448,"England","ENG","Équipes nationales"],
    [444,"Estonia","EST","Équipes nationales"],
    [447,"Faroe Islands","FRO","Équipes nationales"],
    [458,"Finland","FIN","Équipes nationales"],
    [478,"France","FRA","Équipes nationales"],
    [584,"Georgia","GEO","Équipes nationales"],
    [481,"Germany","GER","Équipes nationales"],
    [4469,"Ghana","GHA","Équipes nationales"],
    [16721,"Gibraltar","GIB","Équipes nationales"],
    [455,"Greece","GRE","Équipes nationales"],
    [2654,"Haiti","HAI","Équipes nationales"],
    [480,"Hungary","HUN","Équipes nationales"],
    [470,"Iceland","ISL","Équipes nationales"],
    [469,"Iran","IRN","Équipes nationales"],
    [4375,"Iraq","IRQ","Équipes nationales"],
    [461,"Israel","ISR","Équipes nationales"],
    [162,"Italy","ITA","Équipes nationales"],
    [4789,"Ivory Coast","CIV","Équipes nationales"],
    [627,"Japan","JPN","Équipes nationales"],
    [2917,"Jordan","JOR","Équipes nationales"],
    [2619,"Kazakhstan","KAZ","Équipes nationales"],
    [18272,"Kosovo","KOS","Équipes nationales"],
    [456,"Latvia","LVA","Équipes nationales"],
    [589,"Liechtenstein","LIE","Équipes nationales"],
    [460,"Lithuania","LTU","Équipes nationales"],
    [582,"Luxembourg","LUX","Équipes nationales"],
    [453,"Malta","MLT","Équipes nationales"],
    [203,"Mexico","MEX","Équipes nationales"],
    [483,"Moldova","MDA","Équipes nationales"],
    [6775,"Montenegro","MNE","Équipes nationales"],
    [2869,"Morocco","MAR","Équipes nationales"],
    [449,"Netherlands","NED","Équipes nationales"],
    [2666,"New Zealand","NZL","Équipes nationales"],
    [463,"North Macedonia","MKD","Équipes nationales"],
    [586,"Northern Ireland","NIR","Équipes nationales"],
    [464,"Norway","NOR","Équipes nationales"],
    [2659,"Panama","PAN","Équipes nationales"],
    [210,"Paraguay","PAR","Équipes nationales"],
    [471,"Poland","POL","Équipes nationales"],
    [482,"Portugal","POR","Équipes nationales"],
    [4398,"Qatar","QAT","Équipes nationales"],
    [476,"Republic of Ireland","IRL","Équipes nationales"],
    [473,"Romania","ROU","Équipes nationales"],
    [588,"San Marino","SMR","Équipes nationales"],
    [655,"Saudi Arabia","KSA","Équipes nationales"],
    [580,"Scotland","SCO","Équipes nationales"],
    [654,"Senegal","SEN","Équipes nationales"],
    [6757,"Serbia","SRB","Équipes nationales"],
    [468,"Slovakia","SVK","Équipes nationales"],
    [472,"Slovenia","SVN","Équipes nationales"],
    [467,"South Africa","RSA","Équipes nationales"],
    [451,"South Korea","KOR","Équipes nationales"],
    [164,"Spain","ESP","Équipes nationales"],
    [466,"Sweden","SWE","Équipes nationales"],
    [475,"Switzerland","SUI","Équipes nationales"],
    [659,"Tunisia","TUN","Équipes nationales"],
    [465,"Türkiye","TUR","Équipes nationales"],
    [457,"Ukraine","UKR","Équipes nationales"],
    [660,"United States","USA","Équipes nationales"],
    [212,"Uruguay","URU","Équipes nationales"],
    [2570,"Uzbekistan","UZB","Équipes nationales"],
    [578,"Wales","WAL","Équipes nationales"]
  ];
})(window.IPTV);


/* ---- data/football-config.js ---- */
(function (IPTV) {
  'use strict';
  /*
   * Configuration du club favori (aucune clé API : ESPN, accès public).
   * - table : « compétition → diffuseur », utilisée seulement si le guide TV (EPG) de la playlist ne donne pas le match.
   *   slugs  = identifiants de compétition ESPN ; label = nom affiché ; names = noms de chaînes à chercher dans la playlist
   *   (comparaison tolérante : majuscules, « HD », « FHD », « FR », « 4K »… ignorés ; « bein sports 1 » = « beIN SPORTS 1 FHD »).
   *   Une chaîne n'est retenue par cette table que si elle est la SEULE candidate : jamais de chaîne au hasard.
   * - Pour la changer sans toucher au code : settings.footballBroadcasters (même format) dans le stockage de l'appli.
   * Diffuseurs vérifiés le 12/12/2026 (saison 2026-2027) : Ligue 1 = Ligue 1+ (beIN Sports dès l'été 2027) ; Ligue des champions,
   * Europa, Conférence, Premier League = Canal+ en France, Proximus/Telenet (Play Sports) + RTL en Belgique ; Coupe de France = beIN Sports ;
   * Bundesliga = beIN Sports ; LaLiga, Serie A = DAZN ; Jupiler Pro League = DAZN (Pickx Sports / Play Sports).
   */
  var CANAL = ['canal+', 'canal+ foot', 'canal+ sport', 'canal+ sport 360', 'canal+ live'];
  var BE = ['pickx sports', 'play sports', 'rtl club'];
  IPTV.footballConfig = {
    table: [
      { slugs: ['fra.1'], label: 'Ligue 1+', names: ['ligue 1+', 'ligue1+', 'l1+', 'ligue 1 plus'] },
      { slugs: ['uefa.champions', 'uefa.europa', 'uefa.europa.conf', 'uefa.super_cup'], label: 'Canal+', names: CANAL.concat(BE) },
      { slugs: ['eng.1'], label: 'Canal+', names: CANAL },
      { slugs: ['fra.coupe_de_france', 'fra.super_cup'], label: 'beIN Sports', names: ['bein sports', 'bein sports max'] },
      { slugs: ['ger.1'], label: 'beIN Sports', names: ['bein sports', 'bein sports max'] },
      { slugs: ['esp.1', 'ita.1'], label: 'DAZN', names: ['dazn'] },
      { slugs: ['bel.1', 'bel.2'], label: 'DAZN', names: ['dazn', 'pickx sports', 'play sports'] },
      // Équipes nationales : TF1 pour les Bleus (sources contradictoires : M6 pour les grandes compétitions, beIN Sports pour la Coupe du monde 2026)
      { slugs: ['uefa.nations', 'fifa.friendly', 'fifa.worldq.uefa', 'uefa.euroq', 'uefa.euro', 'fifa.world'], label: 'TF1 / M6', names: ['tf1', 'm6'] }
    ],
    // Noms français des compétitions (slug ESPN) ; sinon le nom donné par ESPN
    competitions: {
      'fra.1': 'Ligue 1', 'fra.2': 'Ligue 2', 'fra.coupe_de_france': 'Coupe de France', 'fra.super_cup': 'Trophée des champions',
      'uefa.champions': 'Ligue des champions', 'uefa.europa': 'Ligue Europa', 'uefa.europa.conf': 'Ligue Conférence',
      'uefa.super_cup': 'Supercoupe d\'Europe', 'fifa.intercontinental_cup': 'Coupe intercontinentale',
      'eng.1': 'Premier League', 'esp.1': 'LaLiga', 'ita.1': 'Serie A', 'ger.1': 'Bundesliga',
      'bel.1': 'Jupiler Pro League', 'bel.2': 'Challenger Pro League', 'bel.cup': 'Coupe de Belgique',
      'uefa.nations': 'Ligue des nations', 'fifa.world': 'Coupe du monde', 'fifa.worldq.uefa': 'Qualifs Coupe du monde', 'uefa.euro': 'Euro', 'uefa.euroq': 'Qualifs Euro', 'fifa.friendly': 'Match amical',
      'ned.1': 'Eredivisie', 'por.1': 'Liga Portugal', 'club.friendly': 'Match amical'
    },
    // Noms français des équipes nationales (id ESPN)
    nationsFr: { '478': 'France', '459': 'Belgique', '164': 'Espagne', '482': 'Portugal', '481': 'Allemagne', '162': 'Italie', '448': 'Angleterre', '449': 'Pays-Bas', '205': 'Brésil', '202': 'Argentine', '477': 'Croatie', '2869': 'Maroc', '475': 'Suisse' },
    // Autres écritures d'un club dans un guide TV (id ESPN → noms normalisés, sans accent)
    aliases: { '160': ['psg', 'paris sg', 'paris saint germain', 'paris st germain'] }
  };
})(window.IPTV);


/* ---- data/football.js ---- */
(function (IPTV) {
  'use strict';
  /*
   * Club de foot favori du profil : calendrier (ESPN, public, sans clé), cache, phase d'un match, chaîne qui le diffuse.
   * - Données : /teams/{id}/schedule?fixture=true (à venir, toutes compétitions) + /schedule (résultats récents, seulement autour d'un match).
   *   Réduites à { id, t, lg, home, away, hs, as, st, sn } et gardées dans cache.football.<club> (reconstructible).
   * - Rafraîchissement : 6 h ; 15 min le jour d'un match ; 1 min pendant un match. Hors ligne : dernières données du cache.
   * - Heures : instants UTC affichés à l'heure de Bruxelles (Intl, repli sur l'heure locale) : heure d'été/d'hiver sans calcul à la main.
   * - Chaîne : 1) guide TV de la playlist (titre/description du programme contenant les deux équipes, au bon créneau) ;
   *   2) table compétition → diffuseur (football-config.js), seulement si une seule chaîne de la playlist correspond. Sinon : aucune.
   */
  var util = IPTV.util, store = IPTV.store, bus = IPTV.bus;
  var CFG = IPTV.footballConfig;
  var API = 'https://site.api.espn.com/apis/site/v2/sports/soccer/all/teams/';
  var TZ = 'Europe/Brussels';
  var MIN = 60000, HOUR = 3600000;
  var CARD_AFTER = 150 * MIN;   // la carte « Match du jour » disparaît 2 h 30 après le coup d'envoi
  var LIVE_MAX = 120 * MIN;     // sans nouvelle donnée, un match est supposé en cours 2 h après le coup d'envoi
  var SOON = 60 * MIN;          // le clic ouvre directement la chaîne 1 h avant le coup d'envoi

  var football = { MIN: MIN, HOUR: HOUR, CARD_AFTER: CARD_AFTER, SOON: SOON };

  // ---------- clubs ----------
  var byId = null;
  function clubIndex() {
    if (!byId) { byId = {}; (IPTV.clubs || []).concat(IPTV.nations || []).forEach(function (c) { byId[String(c[0])] = c; }); }
    return byId;
  }
  football.club = function (id) {
    var c = clubIndex()[String(id)];
    return c ? { id: String(c[0]), name: frName(c), abbr: c[2], league: c[3] } : null;
  };
  function frName(c) { return ((CFG.nationsFr || {})[String(c[0])]) || c[1]; }
  var natAbbr = null;
  function path(id) {
    if (!natAbbr) { natAbbr = {}; (IPTV.nations || []).forEach(function (c) { natAbbr[String(c[0])] = String(c[2]).toLowerCase(); }); }
    return natAbbr[String(id)] ? '/i/teamlogos/countries/500/' + natAbbr[String(id)] + '.png' : '/i/teamlogos/soccer/500/' + id + '.png';
  }
  function combine(p, px) { return 'https://a.espncdn.com/combiner/i?img=' + p + '&w=' + (px || 96) + '&h=' + (px || 96); }
  football.logo = function (id, px) { return combine(path(id), px); };
  /** Logo d'une équipe d'un match : celui donné par ESPN (équipes nationales : autre dossier), sinon déduit de l'id */
  football.teamLogo = function (team, px) { return team.logo ? combine(team.logo, px) : football.logo(team.id, px); };
  // Clubs triés (Ligue 1 et Jupiler Pro League d'abord), filtrés par une recherche
  var LEAGUE_ORDER = ['Ligue 1', 'Jupiler Pro League', 'Premier League', 'LaLiga', 'Serie A', 'Bundesliga', 'Ligue 2', 'Eredivisie', 'Liga Portugal'];
  football.search = function (q, nation) {
    q = util.norm(q || '');
    var list = (nation ? (IPTV.nations || []) : (IPTV.clubs || [])).map(function (c) { return { id: String(c[0]), name: frName(c), abbr: c[2], league: c[3] }; });
    if (q) list = list.filter(function (c) { return util.norm(c.name + ' ' + c.abbr + ' ' + c.league).indexOf(q) >= 0; });
    return list.sort(function (a, b) {
      var ia = LEAGUE_ORDER.indexOf(a.league), ib = LEAGUE_ORDER.indexOf(b.league);
      if (ia < 0) ia = 99; if (ib < 0) ib = 99;
      return ia - ib || (a.name < b.name ? -1 : 1);
    });
  };

  // ---------- heure de Bruxelles ----------
  var fmt = null;
  function parts(ms) {
    var d = new Date(ms);
    try {
      if (fmt === null) {
        fmt = (typeof Intl !== 'undefined' && Intl.DateTimeFormat)
          ? new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour12: false, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' })
          : false;
      }
      if (fmt && fmt.formatToParts) {
        var o = {};
        fmt.formatToParts(d).forEach(function (p) { if (p.type !== 'literal') o[p.type] = parseInt(p.value, 10); });
        if (o.year && o.month && o.day) return { y: o.year, m: o.month, d: o.day, h: o.hour === 24 ? 0 : o.hour, mi: o.minute };
      }
    } catch (e) { fmt = false; }
    return { y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate(), h: d.getHours(), mi: d.getMinutes() };
  }
  function dayNum(p) { return Math.round(Date.UTC(p.y, p.m - 1, p.d) / 86400000); }
  football.parts = parts;
  /** Jours entre « now » et ms, à l'heure de Bruxelles (0 = aujourd'hui, 1 = demain) */
  football.dayDiff = function (ms, now) { return dayNum(parts(ms)) - dayNum(parts(now === undefined ? Date.now() : now)); };
  football.clock = function (ms) { var p = parts(ms); return util.pad(p.h) + ':' + util.pad(p.mi); };

  var WD = ['Dim.', 'Lun.', 'Mar.', 'Mer.', 'Jeu.', 'Ven.', 'Sam.'];
  var MO = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
  /** « Aujourd'hui 21:00 », « Demain 18:00 », « Sam. 20 déc. 21:00 » */
  football.when = function (ms, now) {
    var dd = football.dayDiff(ms, now), c = football.clock(ms);
    if (dd === 0) return 'Aujourd\'hui ' + c;
    if (dd === 1) return 'Demain ' + c;
    var p = parts(ms), wd = new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay();
    return WD[wd] + ' ' + p.d + ' ' + MO[p.m - 1] + ' ' + c;
  };

  // ---------- données ----------
  function parseDate(s) {
    var m = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)/.exec(s || '');
    return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) : NaN;
  }
  function side(c) {
    var t = c.team || {}, s = c.score;
    if (s && typeof s === 'object') s = s.displayValue !== undefined ? s.displayValue : s.value;
    var n = parseInt(s, 10);
    var lg = (t.logos && t.logos[0] && t.logos[0].href) || '', k = lg.indexOf('/i/teamlogos/');
    return { team: { id: String(t.id || ''), name: t.displayName || t.name || '', short: t.shortDisplayName || '', logo: k >= 0 ? lg.slice(k) : '' }, score: isNaN(n) ? null : n };
  }
  function reduce(e) {
    var c = e && e.competitions && e.competitions[0];
    if (!c || !c.competitors) return null;
    var h = null, a = null;
    c.competitors.forEach(function (x) { if (x.homeAway === 'home') h = side(x); else if (x.homeAway === 'away') a = side(x); });
    var t = parseDate(e.date);
    if (!h || !a || isNaN(t)) return null;
    var st = (c.status && c.status.type) || {}, lg = e.league || {};
    return {
      id: String(e.id), t: t, lg: lg.slug || '', lgName: lg.name || '',
      home: h.team, away: a.team, hs: h.score, as: a.score,
      st: st.state || 'pre', sn: st.name || '', clock: st.shortDetail || '',
      venue: (c.venue && c.venue.fullName) || ''
    };
  }
  function ckey(id) { return 'cache.football.' + id; }
  function load(id) {
    var c = store.get(ckey(id));
    return c && Array.isArray(c.events) ? c : null;
  }

  var inflight = {}, retryAt = {}, loadingFlag = {};
  football.loading = function (id) { return !!loadingFlag[id]; };
  football.offline = function (id) { return !!retryAt[id]; };

  function sigOf(events) {
    return events.map(function (m) { return [m.id, m.t, m.st, m.sn, m.hs, m.as].join(':'); }).join('|');
  }

  /** Rafraîchit le calendrier du club (en arrière-plan, jamais bloquant). Résout true si les données ont changé. */
  football.refresh = function (id) {
    if (!id) return Promise.resolve(false);
    if (inflight[id]) return inflight[id];
    var cache = load(id), now = Date.now();
    var needRes = !cache || cache.events.some(function (m) { return m.t > now - 8 * HOUR && m.t < now + HOUR; });
    var base = API + id + '/schedule';
    function get(url) { return util.fetchJSON(url, 20000); }
    loadingFlag[id] = true;
    var p = Promise.all([
      get(base + '?fixture=true'),
      needRes ? get(base).then(function (j) { return j; }, function () { return null; }) : Promise.resolve(null)
    ]).then(function (rs) {
      var map = {}, list = [];
      function add(j, recentOnly) {
        ((j && j.events) || []).forEach(function (e) {
          var m = reduce(e);
          if (!m || /^tbd\b/i.test(m.home.name) || /^tbd\b/i.test(m.away.name)) return;
          if (recentOnly && m.t < now - 3 * 86400000) return;
          map[m.id] = m;
        });
      }
      add(rs[0], false);
      add(rs[1], true);
      Object.keys(map).forEach(function (k) { list.push(map[k]); });
      // Résultats indisponibles cette fois : on garde les matchs récents déjà connus
      if (!rs[1] && cache) cache.events.forEach(function (m) { if (!map[m.id] && m.t < now && m.t > now - 8 * HOUR) list.push(m); });
      list.sort(function (a, b) { return a.t - b.t; });
      var changed = !cache || sigOf(cache.events) !== sigOf(list);
      store.set(ckey(id), { at: Date.now(), events: list });
      delete retryAt[id];
      return changed;
    }, function (e) {
      console.warn('[football]', e && e.message);
      retryAt[id] = Date.now() + 5 * MIN; // réseau ou API indisponible : on garde le cache, nouvel essai dans 5 min
      return false;
    }).then(function (changed) {
      loadingFlag[id] = false; inflight[id] = null;
      bus.emit(changed ? 'football:updated' : 'football:checked');
      return changed;
    });
    inflight[id] = p;
    return p;
  };

  football.matches = function (id) { var c = id && load(id); return c ? c.events : []; };
  football.cachedAt = function (id) { var c = id && load(id); return c ? c.at : 0; };

  // ---------- phase d'un match ----------
  /** 'pp' reporté · 'cx' annulé · 'in' en cours · 'post' terminé · 'pre' à venir */
  football.phase = function (m, now) {
    now = now === undefined ? Date.now() : now;
    var sn = m.sn || '';
    if (/POSTPONED/.test(sn)) return 'pp';
    if (/CANCEL|ABANDON/.test(sn)) return 'cx';
    if (m.st === 'in') return now > m.t + 3 * HOUR ? 'post' : 'in';
    if (m.st === 'post') return 'post';
    if (now >= m.t) return now < m.t + LIVE_MAX ? 'in' : 'post'; // pas de nouvelle donnée : estimation
    return 'pre';
  };
  football.live = function (m, now) { return football.phase(m, now) === 'in'; };

  /** Prochains matchs (en cours, à venir, reportés, terminés depuis moins de 2 h 30) */
  football.upcoming = function (id, n, now) {
    now = now === undefined ? Date.now() : now;
    var out = football.matches(id).filter(function (m) {
      var ph = football.phase(m, now);
      if (ph === 'cx') return false;
      if (ph === 'pp') return m.t > now - 3 * HOUR;
      if (ph === 'post') return now < m.t + CARD_AFTER;
      return true;
    });
    return n ? out.slice(0, n) : out;
  };

  /** Match de la carte « Match du jour » : aujourd'hui (heure de Bruxelles), ou fini depuis moins de 2 h 30 */
  football.todayMatch = function (id, now) {
    now = now === undefined ? Date.now() : now;
    var best = null;
    football.matches(id).forEach(function (m) {
      var ph = football.phase(m, now);
      if (ph === 'cx' || ph === 'pp') return;
      if (ph === 'post' && now >= m.t + CARD_AFTER) return;
      if (ph === 'pre' && football.dayDiff(m.t, now) !== 0) return;
      if (!best || (ph === 'in' && football.phase(best, now) !== 'in')) best = m;
    });
    return best;
  };

  football.opponent = function (m, id) { return String(m.home.id) === String(id) ? m.away : m.home; };
  football.competition = function (m) { return (CFG.competitions && CFG.competitions[m.lg]) || m.lgName || ''; };

  // ---------- chaîne ----------
  function words(s) { return ' ' + util.norm(s).replace(/[^a-z0-9+]+/g, ' ').trim() + ' '; }
  var STRIP = { fc: 1, cf: 1, ac: 1, as: 1, aj: 1, rc: 1, sc: 1, us: 1, ss: 1, afc: 1, sv: 1, vfb: 1, vfl: 1, rcd: 1, ud: 1, cd: 1, club: 1, de: 1, the: 1, stade: 1, olympique: 1, royal: 1 };
  var TOO_GENERIC = { paris: 1, saint: 1, real: 1, united: 1, city: 1, sporting: 1, athletic: 1, inter: 1, royal: 1, standard: 1 };
  var aliasCache = {};
  /** Écritures d'une équipe dans un guide TV (normalisées) */
  football.aliases = function (team) {
    var key = team.id + ':' + team.name;
    if (aliasCache[key]) return aliasCache[key];
    var out = [];
    function add(a) { a = a.trim(); if (a.length >= 3 && !TOO_GENERIC[a] && out.indexOf(a) < 0) out.push(a); }
    [team.name, team.short].forEach(function (n) {
      var w = words(n).trim().split(' ').filter(Boolean);
      if (!w.length) return;
      add(w.join(' '));
      var s = w.slice();
      while (s.length > 1 && STRIP[s[0]]) s.shift();
      while (s.length > 1 && STRIP[s[s.length - 1]]) s.pop();
      add(s.join(' '));
    });
    ((CFG.aliases || {})[team.id] || []).forEach(add);
    if ((CFG.nationsFr || {})[team.id]) add(words(CFG.nationsFr[team.id]).trim());
    aliasCache[key] = out;
    return out;
  };
  function hasTeam(text, team) {
    var al = football.aliases(team);
    for (var i = 0; i < al.length; i++) if (text.indexOf(' ' + al[i] + ' ') >= 0) return true;
    return false;
  }

  function tableFor(m) {
    var custom = (store.get('settings', {}) || {}).footballBroadcasters;
    var table = Array.isArray(custom) && custom.length ? custom : CFG.table;
    for (var i = 0; i < table.length; i++) if ((table[i].slugs || []).indexOf(m.lg) >= 0) return table[i];
    return null;
  }
  /** Retient la chaîne choisie pour une compétition (ou l'oublie : channelId null) */
  football.rememberChannel = function (m, channelId) {
    var s = store.get('settings', {}) || {};
    s.footballPref = s.footballPref || {};
    if (channelId) s.footballPref[m.lg] = channelId; else delete s.footballPref[m.lg];
    store.set('settings', s);
    chanMap = {};
    football.warm(0);
  };
  football.broadcaster = function (m) { var r = tableFor(m); return r ? r.label : ''; };

  function chanKey(name) { return IPTV.channels && IPTV.channels._parse ? IPTV.channels._parse(name).key : util.norm(name).replace(/[^a-z0-9+]/g, ''); }
  function patKey(n) { return util.norm(n).replace(/[^a-z0-9+]/g, ''); }
  function rankOf(name) { return IPTV.channels && IPTV.channels._parse ? IPTV.channels._parse(name).rank : 2; }

  var REPLAY = /\b(replay|rediffusion|resume|magazine|best of|bande annonce)\b/;
  var MATCHWORD = /\b(match|foot|football)\b/;

  /**
   * Chaîne des matchs donnés, en un seul parcours des chaînes (appel différé : jamais pendant la navigation).
   * Retourne { matchId: { channel, how: 'epg'|'table', label, prog } } ; channel = null si introuvable (label = diffuseur connu).
   */
  football.resolve = function (clubId, matches) {
    var live = (IPTV.catalog && IPTV.catalog.live && IPTV.catalog.live()) || [];
    var epg = IPTV.epg, club = football.club(clubId);
    var out = {}, best = {};
    var info = matches.map(function (m) {
      var mine = String(m.home.id) === String(clubId) ? m.home : m.away, opp = football.opponent(m, clubId);
      return { m: m, mine: mine, opp: opp, row: tableFor(m) };
    });
    // 1) guide TV
    if (epg && epg.range) {
      live.forEach(function (ch) {
        info.forEach(function (x) {
          var m = x.m;
          var progs = epg.range(ch, m.t - 4 * HOUR, m.t + 30 * MIN);
          for (var i = 0; i < progs.length; i++) {
            var p = progs[i];
            if (p.start > m.t + 30 * MIN || p.stop < m.t + 10 * MIN) continue; // programme qui commence peu avant/après le coup d'envoi, ou déjà en cours à ce moment
            var text = words((p.title || '') + ' ' + (p.desc || ''));
            if (REPLAY.test(text)) continue;
            var score = 0;
            if (hasTeam(text, x.mine) && hasTeam(text, x.opp)) score = 3;
            else if (hasTeam(text, x.mine) && (MATCHWORD.test(text) || (/\b(direct|live)\b/.test(text) && /\b(ligue|coupe|champions|nations)\b/.test(text)))) score = 2;
            if (!score) continue;
            var gap = Math.abs(p.start - m.t), q = rankOf(ch.name);
            var cur = best[m.id];
            if (!cur || score > cur.score || (score === cur.score && (gap < cur.gap - 5 * MIN || (Math.abs(gap - cur.gap) <= 5 * MIN && q > cur.q)))) {
              best[m.id] = { score: score, gap: gap, q: q, ch: ch, prog: p };
            }
          }
        });
      });
    }
    // 2) table compétition → diffuseur
    var cands = {};
    info.forEach(function (x) {
      if (best[x.m.id] || !x.row) return;
      var keys = (x.row.names || []).map(patKey), found = [];
      live.forEach(function (ch) {
        var k = chanKey(ch.name), ok = keys.some(function (pk) { return k === pk || (k.indexOf(pk) === 0 && /^\d{1,2}$/.test(k.slice(pk.length))); });
        if (ok && found.indexOf(ch) < 0) found.push(ch);
      });
      cands[x.m.id] = found;
    });
    // 3) chaîne retenue par l'utilisateur pour cette compétition (choix fait dans la liste « Sur quelle chaîne ? »)
    var prefs = (store.get('settings', {}) || {}).footballPref || {};
    function pref(m) {
      var id = prefs[m.lg];
      if (!id) return null;
      for (var i = 0; i < live.length; i++) if (live[i].id === id) return live[i];
      return null;
    }
    info.forEach(function (x) {
      var id = x.m.id, b = best[id], label = x.row ? x.row.label : '', pc = !b && pref(x.m);
      if (b) out[id] = { channel: b.ch, how: 'epg', label: b.ch.name, prog: b.prog };
      else if (pc) out[id] = { channel: pc, how: 'pref', label: pc.name, prog: null };
      else if (cands[id] && cands[id].length === 1) out[id] = { channel: cands[id][0], how: 'table', label: cands[id][0].name, prog: null };
      else out[id] = { channel: null, how: '', label: label, prog: null, cands: (cands[id] || []).slice(0, 8) };
    });
    return out;
  };

  // Résultats mémorisés par match (calculés hors du chemin de navigation)
  var chanMap = {}, chanAt = 0, warmTimer = null;
  football.channel = function (m) { return chanMap[m.id] || null; };
  function relevant(clubId) {
    var list = football.upcoming(clubId, 3), t = football.todayMatch(clubId);
    if (t && !list.some(function (x) { return x.id === t.id; })) list.push(t);
    return list;
  }
  football.warm = function (delay) {
    clearTimeout(warmTimer);
    warmTimer = setTimeout(function () {
      var teams = football.teams();
      if (!teams.length) return;
      function sig(m) { return Object.keys(m).map(function (k) { return k + (m[k].channel ? m[k].channel.id : '-'); }).join(); }
      var before = sig(chanMap), r = {};
      teams.forEach(function (tm) {
        try { var x = football.resolve(tm.id, relevant(tm.id)); Object.keys(x).forEach(function (k) { r[k] = x[k]; }); } catch (e) { console.warn('[football] chaîne', e); }
      });
      chanMap = r; chanAt = Date.now();
      if (before !== sig(chanMap)) bus.emit('football:channels');
    }, delay === undefined ? 400 : delay);
  };
  /** Chaîne d'un match tout de suite (clic) : mémorisée, sinon calculée */
  football.channelNow = function (m, clubId) {
    var c = football.channel(m);
    if (c && Date.now() - chanAt < 3 * MIN) return c;
    var r = football.resolve(clubId, [m])[m.id];
    chanMap[m.id] = r;
    return r;
  };

  // ---------- planification ----------
  function interval(id, now) {
    var evs = football.matches(id), i, m, ph, day = false;
    for (i = 0; i < evs.length; i++) {
      m = evs[i]; ph = football.phase(m, now);
      if (ph === 'in' || (ph === 'pre' && m.t - now < 10 * MIN)) return MIN;
      if (ph !== 'cx' && ph !== 'pp' && football.dayDiff(m.t, now) === 0) day = true;
    }
    return day ? 15 * MIN : 6 * HOUR;
  }
  function phaseSig(id, now) {
    var t = football.todayMatch(id, now);
    return football.upcoming(id, 3, now).map(function (m) { return m.id + football.phase(m, now); }).join(',') + '|' + (t ? t.id + football.phase(t, now) : '');
  }
  var lastSig = '', timer = null;
  function tick() {
    var teams = football.teams();
    if (!teams.length) { lastSig = ''; return; }
    var now = Date.now(), busy = IPTV.player && IPTV.player.isOpen && IPTV.player.isOpen(), s = '';
    teams.forEach(function (tm) {
      var id = tm.id, c = load(id);
      if (!busy && (!c || (now - c.at >= interval(id, now) && now >= (retryAt[id] || 0)))) football.refresh(id);
      s += id + '#' + phaseSig(id, now) + ';';
    });
    if (s !== lastSig) { var first = lastSig === ''; lastSig = s; if (!first) { bus.emit('football:updated'); football.warm(); } }
  }
  football.tick = tick;
  football.start = function () {
    if (timer) return;
    timer = setInterval(tick, 30000);
    if (timer && timer.unref) timer.unref(); // tests Node : ne garde pas le processus ouvert
    tick();
  };
  /** Équipes favorites du profil courant : club et équipe nationale */
  football.teams = function () {
    var P = IPTV.profiles, out = [], c = P && P.club && P.club(), n = P && P.nation && P.nation();
    if (c) out.push({ id: c, kind: 'club' });
    if (n) out.push({ id: n, kind: 'nation' });
    return out;
  };
  football.enabled = function () { return football.teams().length > 0; };

  bus.on('profile:selected', function () { lastSig = ''; chanMap = {}; tick(); football.warm(1500); });
  bus.on('profiles:changed', function () { lastSig = ''; setTimeout(function () { tick(); bus.emit('football:updated'); football.warm(); }, 100); });
  bus.on('football:updated', function () { football.warm(); });
  bus.on('epg:updated', function () { if (football.enabled()) football.warm(1500); });
  bus.on('catalog:updated', function () { if (football.enabled()) football.warm(1500); });

  // Ligne de l'accueil : « [Équipe] — Prochains matchs » pour le club (kind 'club') ou l'équipe nationale (kind 'nation') ; null si rien à montrer
  football.homeRow = function (kind) {
    var tm = football.teams().filter(function (x) { return x.kind === (kind || 'club'); })[0];
    if (!tm) return null;
    var id = tm.id, club = football.club(id);
    if (!club) return null;
    var horizon = tm.kind === 'nation' ? Date.now() + 30 * 86400000 : Infinity; // équipe nationale : seulement les matchs des 30 prochains jours
    var items = football.upcoming(id, 0).filter(function (m) { return m.t <= horizon; }).slice(0, 3).map(function (m) {
      return { id: 'match:' + m.id + ':' + id, kind: 'match', name: m.home.name + ' – ' + m.away.name, _m: m, _club: id, _sig: football.phase(m) + m.t + (m.hs === null ? '' : m.hs + '-' + m.as) };
    });
    if (!items.length && football.loading(id) && !football.matches(id).length) {
      items = [0, 1, 2].map(function (i) { return { id: 'match:skel' + tm.kind + i, kind: 'match', skeleton: true, name: '', _club: id, _sig: 'sk' }; });
    }
    if (!items.length) return null;
    return { key: tm.kind === 'nation' ? 'nation' : 'club', title: club.name + ' — Prochains matchs', items: items, clubRow: true };
  };
  // Cartes « Match du jour » (une par équipe favorite ; un même match n'apparaît qu'une fois)
  football.dayCards = function () {
    var out = [], seen = {};
    football.teams().forEach(function (tm) {
      var m = football.todayMatch(tm.id);
      if (!m || seen[m.id]) return;
      seen[m.id] = true;
      out.push({ id: 'matchcard:' + m.id, kind: 'matchcard', name: m.home.name + ' – ' + m.away.name, _m: m, _club: tm.id, _sig: football.phase(m) + m.t + (m.hs === null ? '' : m.hs + '-' + m.as) });
    });
    return out;
  };

  football.start();
  IPTV.football = football;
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
  var META_KEYS = ['id', 'name', 'avatar', 'type', 'likes', 'club', 'nation', 'created', 'updated'];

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


/* ---- seasonal/christmas-art.js ---- */
(function (IPTV) {
  'use strict';
  // Illustrations du mode Noël (générées avec Gemini, détourées) ; sources PNG dans assets/noel/
  IPTV.xmasArt = {
    hat: { w: 260, h: 209, src: 'data:image/webp;base64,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' },
    pom: { w: 90, h: 88, src: 'data:image/webp;base64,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' },
    holly: { w: 150, h: 132, src: 'data:image/webp;base64,UklGRoIcAABXRUJQVlA4WAoAAAAQAAAAlQAAgwAAQUxQSOsJAAABsIb/n2E70u9fVSfWMBzPxMlYayVZ27Z3g7W9Y1uLsW3bth0txjO5t+tf/9+Le06fc6q78zoiJgBNGuAPPAMea5cSsNnF/CvC2oUHPrqK3BV+bUICRu1H6qr14ZrLuW7EA++7lxp5PQRN7ks5D0w7mVQqr4ZvLn/wDAQvQ8R7ASbt8wKZSOXRzeUwi8+8A4DzzgHAvH1fIJUkI3/UXB4LE3nwm1oAMGLXL1xJUo3tPo7QXN9hYeTDpx9z7OWPkaQa2ys/3FzirqBSjW1NlSWbzGGTQQ5NqqqJ5SM/2lgeX6QO6Wnk55tKxD/I1Ie/wjeTx/to7Lny0oYSLw9a6sddThqphd9T2ceUFohvoIC3DKr1Q3kxgjROwBbPM7Gvys+g1QginaSFzR6isr+WXtgJ3kv9Ab59AHZ+nsp+G1/8GAAv9SZYdzI6rv/zASb238gL3zkZNe+w1RMHfGjBwoULFu22nEzM0Yxcdf72cHUGj3PYWY2ZasGHN3ZSa0EWc1DbGrNV3jsegloXrL+axryTPTkJDjXvcDk1L0vFtvCoey/H5Zb4FQTUHz6XmfJyBNS/w6w3zHJKaUfxDQAMe4Ipo8iT4NGEggeySlyAsPaR+MQIyNpH5AHwaIgHcyr4e7QaQTDuubz+1BAe26txLUT+SM3q99IQuD6ryMPgm6CFd65JzNj4/FiRmhPnAkbdRc2Jyi8g1JsDgOnXMDHrZHcP967WMHL6DocMMDFz5WGAry3Buqc9MEhSmb3yqAmob986nsnUWEHlfZ8YJnUlMvxWKquYEnnf+iI1BYcZryXLzxJ5yYdbqPGAb1GzU/KuD6HexeM6ambKV37QgnipM3iZEc1yMuU1WwEede9xCDUjU+7m4AX1J7OTZaT8KZxDEzq5kJqN8qdoCRox4MuMuUQejyBoRoctXzPLw2z5JHFoSodzqXlE7oeAxmzhF4x5KL8nzSF+2GXUPIwfgG8K8TiCibl8pDk8vsbITCOXSauepDuHiS+llM9pCPUE11XAnozM1ZK9Gb6e4KScYNgqszxSjFrYnRNEakeAY78HuFIeO8UcTKOx7f8/C19Do5/j/iMQygQsYWS/LZLk42ef9tMFO27oAUB8rThsvibxiulwrpPHQf1TkmftttMYlPSoVyfzaQX/sxjwrtNe/bLE4sC3AUAI3nsBnMfUwzeGqw+Pv1Kp5CXbAuKdAAHf7JOSJ2wLuOAEbcUDn3me82rEy8TXaaRFvnbcTAAILsjcAVofjMs/BgSPji4Am51OFttUxgXXTQDOY+JQJd+45vNTBACGrehHStdvDOfQ3gcPTPzTK0yRb4OvCAAJwYkAIhICMOJQKtubkhy8+dc7zh+Bm5h6ZnxlAkZ4H0KrFRwATP/D/0ml8m1SDWn95vPbo62IAIBbdD2VJU0Thz50x6u0PqxZPA+d3a6fOHWQVCOVf0SoRMAvma77xTfnjRUAI6Z9/qfXksouTTWx/wMHf/DtX168dOnSfz1OkmokafzveOeq4LCJkqSuvvWSC654/A2SKbGnKVl/lKWjGtsnHgrvKiAY+7zFIrKjFokVtWjUoigKTcayyj8B3kkZcS4DeJzGSJolVU3GSht7qjxnSwA++PYBeQYcMqTOE984dvuJKDl86syxWexdd1SSL5+9bNFOO+yw88If/ev+YuVUkQwOqT2asstlCOi7w/n1R9KiprZa6EtTxPVNsM4LtAYoG3koPPru3dY0NmrB70rIAP+mNovZO+H75jFzwKxRjAObw/VLfLiZiQ2zZrO+uYAjqGyatGu/PLAHlVVNVhFGflNCPyRgzIlUNm7kP+F75zzwlvuprGx6NiarhlkxXXxPxHsBJh9WMLKqxjWTPstYDSoPQ+iBeADY9G8vkImVVbsEOIBFNZj4NoTugPV3+cLViVRjdRM/IC38m1oRe2ZD+C4c5pz1DEmqscJqj4wU590xTJWg8vpR8OXEbXIXY1JWO/J98BCHc6iVoPKK9RBKQTD+MSZW2gruDg/Ay/w1ySpB5X0zEKQMPOZrsmpxf3gBAME9TNVg5OqPAd6VQAu7UStkqfgFvGBokN8zVoTKdNQ0wHnXwclWtApp+i6CoK3D/IJWERr58t83Q0mRkfcxVca4KjhBe8GENdWhKVmc8f4pkDbwOJZamcjT4dBJht/JVBnSlOTAjiV2q1DiRyV0QsDhjBUireBfR7pOf6uOcc1ESKml1Eopl6Gzx5FVemF8KY+FTFVSHo2WdHC4sjrKq0TK7UCrULKnxjhBe4eJ/6VVJfJoBJR0mFupyL8ioMRcGqtzCFrlZlXJ7OXNxXUK+B61Qod2s02VEp9EWRdur0RSTUMORij3pmo9ICUcphW07NQ4VAseVM5jEZNpjFGtAsprIZ08fkdl5mbkgxdd/BBJPQStMgHfs0G21ypcU0bCc0yZGXn0NiOBUbN+sZJHlWthH/KNGw/Z/6CzX6NZbon3o7PHt6nM2/jqJwF4D2C9Y3eHL+Nw1Ut/nCIAMHEvmmX3ZAnnHszNtHgXvBNAnAcE5cOSTQC0QnDAl5NabstHQ9p4fMOUeSu/gRY6ikP3XgQApIWvUvNisnfADxE3+gmmvJQnIUinHnqHzgFHUfOKPLCdx28YmbWlVzd2Dnk6P/pZS1kpb4MD4DD7lWS0pLGIMRaaUg+SxmQpqrWJ/BMCcg34PDUr4xuz4QCPc1hoZOmkXaixs5I0+98kcdmIG/WwpZwY+TcJAD5igyT/+/g1ey77/veX/OpfDz5LMpUwJR8/7kcff/8nFl/6CpUsuB8C8g34HmNWyivhgPAg+eSFX52IkiM/cTGZOih5/fvQcfOzqZb4LvEZCTZ91axNikVRxNQvWtxJHH7D0781HgDEt0IIwQHAh5cztYlc+VUALnjvgwN2Y8EbIMjZ4d+MJNXYXlOfIg9GwA/nAPBeUFJ8wOwVKZFU3jITzqOjc/g704FoZdWSbw1R8vZ9/vyXP/9zOanWF7OXNhYHeC/oehg+ZEpGXjwBLZSVgNP5fvisBJsMMBkvWSAYOv4z15BaymJqZxrNyMhfIwSHnrZwPjXy7BHwKO+w7gXjIVnB4XxG/gRAaLVaHnBfWM3YyRK7jCml5ycKeuzlAyx4gYdD9x65t3Bgsk/DebSVINj4Emq7RC4/7KMzp0+fPn3G25Ycu3KAtEEuRs8l3MY7xsKhe0H2Acv4ZQxD2QAcxDgk8f/fHIOyYzf/7YMknx7XM48rX54Gh15Kdg5zfoOA8s7hAEYy8enZQPCurQ8eABadN8DP9MzhK2+HR206dCsBp1EtvbI9hgnKigsAZh91bs+GCupSPLp3btyjHOSfMQzdew9s2AfnUOsO81/T5Rs66QHgAprb4ws8Hh49luaCxzELxPUKAFZQOCBwEgAAEEkAnQEqlgCEAD5JHoxEIqGhFxnNwCgEhLEEOADKGA1efk/+q81Sy/6f+y7zXXvmxVQPmP/vfU5+nvYI/WHph+YT9rP1p933/kesL+5eoB+snrYepZ+6XsE+XT7Ff9l/6/sEfsf/6PYA///qAcKT/Efw3/V3yH/y341ebPjb+De5nr9Y86FKP1lo8o9RH8l/o/gU77yxvoNe6P2rwG9ZvwZ7AX6oeL340dAT+c/1n/qf378t/pl/uf/X/r/y39x/6D/kf/F/kvgG/k/9H/6f9w/zHvVeyT9o/ZF/WxuSHcQp+/h5NDAd7wpLUDjVy2K47CrZWzukmEo8DgqeT+HAvI3ysab3FGy51re35dlH12ErX7Dqhw5tL2h12MPhLFBljgxTai16MoZ512HtOJ9/9yM+pzuapJgJYoerS0wvwuphDy3GhqC8PBSkky95OUMhshuhqznvvQHOSQ0zKnXpsWZWq90OejIozauKJEsvvIOC0remXkcuFqtoV+s7sTYxO7thTt+tiHbwVT2yqyXsRKkT6XGA1HpsGB/VN/NkxngTNU2xMjIJuEFWVhkOu6WYAWWq2VDUYLHsFw+k2qed/kCe5G+5CvbzQCmfzp+mNijAl47txdka2iLtIooescii1vLLqrVLjaC9Wc8b5awvcwcYv101dKJL3V8u4hZZWsbMIya7zDlpVCeHXGryI2Rb6nPu33agnNnSj/Wjgw0YpD+jwQraQvj2ou1QEY48kv0k8VxcaGRFua4NI6pXj/GeiG6AkLBYkiStoP13hw41RaAA/vHGgSAPyCorV36v5E9NF3szwamGcD2fgRxu+o43segz5OFhxm4AKhdbNv/BMJ1t0HUfzV9mdrItXoli/0j4f/8qgR9Eb8u8wEUknOiPaDi/10ms7/mNhPM/RCFqzD6kG/XpM/xOONm7j5uNCBshqXztuQJTogakrbTB1ZCt2spu54SeJX5QH6b+V42q+UhaY2asiDJJAB/ht9SWYbN+PT9f1oXqycjNdUU6y/4G+GBNPeNRPBjOel6LSmFxpgCwoU6OjwDvr+laiSFr1681yBtHQt/NARS0NNpPKVthafPxMNKKAvmxf+sVyMlAKLWXhbiLr+eNFVVyzpOkOOd8cX+4DYYVlTnly1my8GU8TJVNpC7fdoSxtSApSngw/JEDXBIdNoyUCY7WoSzrHbUAE3+dIztuoKl83nbXCjkZ5wNw/X5k8VieCTSECfOEx5OZ+f2sBF98zSHaSUy9mCRrek/3NYVy8/orxNi0JcgkTdkmv52WtlFj2Wi3lLRxpcSR93R5xniwFO/oHnTV7AmciGuy651BG1IJPRLh6ynyhmSti0FGpMGAKY7VJlhBQX1Sr7yGfpC2v4RSz4IEeakULuPAP0kP+GIEkPu4vsgwSMoysBHDgswNva+TSdUfvz2c89H+pj+qBTI43VefdboXZVdMrZJFvNLPplbV6E/+efVi6Mhzi9ZAeqtBbWeQfdUOAaUGH8p2WRjZg1hvEC4cqUGUUAN8DC0Xgdd9RXiC9rZZ1oBmJvh/j3hH3zP4eAfJyesJpV/tL7fsBQZT/+4o1zWWCoHvsovBEqhrGbOIuq35MRwdD4awSG3v23nWdbmndkCTtcYqP9e1TZGxQTYAAu2kon3myx5iEWEaqyhKMbnB3xzKuWzSP1zBPrwrWoK7ToCk/WRfNr+OOW28Hv5j0QfGyIcisrQNxhaTn4DTG8jcPKV2uZJVzv7ruEjSZzfoud4uNtC90EdOPB0Id79o75V622Uhpf9F4LhFWIUqt4LWO7d8K0kJeEnlP75HZgv3z9cAG90CJ14Z6XPO8Pv1OR3t0W+U/yKC/leTXvBeLokZrU/KJnszAnmaWfzK2Vh8Mm7UzfdshVX/iUkjQAMvfA+Mi6FWSXDJvqReSe57ItBCEoSY+GMfFpycQBZ/g/TTtVIqiWv4XrpJVgZG3sFw9/odtk4K6BuBKFKdLM25iWJeB9vgGzmfzjvgWsKro0WInDmGSGv/GF6y2eSF67xzHlGEXq2vVTdksZbDsX4Ad6cYYV4w8DKqy2U2niHnlgpl/RyJ3MjiVjE1YAEm43cjtJ6czSUWnsF07yALLh3kABPK5UVK38jTQpKH2lxNJYctBxXguKx64fHljFWMP7Kiy+3Vaw6Ll+WU6Jubs5ACMe4FzjRK47+zR0Gc1cj+v8HnuXv7//Bq69sdfP0Nyc6k61rqfI0cUIed/ogkIpsmAPkDIELvUexTXEm2FqszJnuslizNhvm/k2VbbNUWaJ45JSjA1raUVrrI6VuXHAiw/YAp4/CCw97RJ/AWywwUTmBO1dHC1NjuyxfLpCP0PZKC6MtpzcRfqN+LVk2onNrE5qu/vYCukFhQ6SunPw2q6cX//9vRe+ZASGimG+LxT3rLWE6l+lImGmm+T62WoR602xlyUB6ZObztvJUqqUC1JDw7xktrd36J0Mg9tK1rHlR+mOdaeRpvHcOJgKSUZcUW0cw2pT932ZVnspSqK0xP4VlBOiY8UEihDIbiRVn+Bn2b6pkJLrWihjyDwAkLcDDPTwzCDD/HAIunXueDrdY2JNsyv0Q3sb/msy2+wGpF9llgTPp5//rhJpY10AOjBBDJ3uvVojP1mh2i5OTi4WWi4nrCT69SsWyxk9SeiDqQIYN1fpIxBs4KzqFACdjF1EHiyBH0pAYcC/ICiiqRKDz3xPkXUWlIUyY1Uc5hQBhr7978qevK3hUH7m3dzayzblnMVqOGcT/aUKJqWe6qyXonx8d2qNAcWj0x48aTrqgz3sli6WWbyMaVvmJF77OJyr5LHRkmWmVzWMA9xP9JzanailMnJB43xiJ0JJ7DWikzYRgzqtkVv/+9NxbZTcT/IP+bDZ43XbrFeEStfTxzDGAlVneLJmlkp0zpXS5XHuDWJ8E8Xrmm9sm+GgfgyqbMcT+n4A85xOjPWbPmCrg8jRbw2UpZ2+o3NaC7K1mYmYffhgnVuRlPI3AkdTvUK2ISY5e71B/Rby+SfjlcdaoI1xqGhn45W9KFl5UENiAAk2BcmO+lNglDUuKzra/pbcR0XhW06HpRz8OzQC0DiQ5L575FpgbeC0scNQfTmnS0dguvTq2YgsCD5+IQlMd/jq8qY4vg1PvstToNsh/T6IY0lGOub/E8CSTxHkLZOgtYICF7KvnYuc/TWnutdkmtRb8MnGF9L02yup6zT8gBCFGrBhfbtC3lZ6oMw2OmHMNxPSdAP3uqf4hUdrPhXGH1zH3p5cd7q0CtEVbJ9TrmQufv/YW5E06rQ8hNbA61/mlmXOtHwUGKxCWmtUqEF9rfZMnBJkdYTri5QVGJByray/dlL8HTFcZTI2bhyJ+HAk7VHirFEMUTicUYJUUi7O2GeR+O99nZqGcfFW5Cbsc9hZ7SFr8lZxO5M9bl8A0R7XKDVHMrqve8YFy2ZdpV+S3hykMvcNv7Lcw7LjacIfJ/b5Rc289fCzB7AZ4GDHif7ZMIlrIHd/0Q9GeHKrbSjNeYgT2POXSMBNPgS3Cz8KZsOPRtayrfghXOn9hA08ase3b+8J2a1ctnHInPC+qehoznfxpnwuAryDN22F433RbcOWZxoZY5FP//ph6SG7/ok//U/ARnEbExRT93Zzfms0YNgVGYR8COSX1ehpIADgSb6uOH50U4EGx5IW+kqdLZslGFzcvOHHOtGq8wPZOt3xa/my8eM8/giLv963RjNks0A+W9D/bB5fpLNoKziAL/HUZ6WAv8r+mGV/2+x6XGcEOH7AkK+DSWRhA7Z1X4JRQQ5OINHviHdURMrf9hjTvMQpbTnGhyXPjdo8WbCj1nMNUHNR/8Xt+xdP+0C0+8X1r9v36aNwyJ+g3w+fZal+GamOBufQkEd+tQ+qYZTL1j5hfhjk1mJD3SlFk7/jhM1fgB05UdXkJoIDYTDpyeK2twNovOPnJtD7aS8N+cZQfG09ePUoaJ1XTJCzkSFleuU9Dn6zjbQPNv7rxBYyW2O98lh4flO9Y3qrjaaYRIXsh1PaHJcYxBGShx+5LW2ObG7m0Tpi1nDKe7H5siRTYcTvqfTgSdC1kuImSYbSd5gZgSMkGW9pmRbHOijeo2EBsZvaesGZLoHEk2rbri2JpvWX4Tovikm0sxHZIKwLHTIWdZBMuwk6Tnf9v9o8kVXDk+dqYAM64EiiOZqTiJnWe7XBi5/0hPdUQ3qhJhCcypD5Wy65dFgn1Sh/USSlKsRJltRoQU+kjR3S0IfEuD9ELco+s7c6SfQh/9HC+QQXslNIRVYXeZJGBuY8Ip6KMs8gTnnUGU5hldqwH//9tvIxr3RG+rOpS58dP1MATZwAbNzXFJYQqbin3741jHhUy6ftLb41WHdEZ/K9jcs7/jrvj/HZQF4b3vUm+xn2+PtOVhkojIocqMUJ+Sg9DYoMgAn9B9k3M8CZ7Ytv4OPJylwnu7wqQW2P7VQVuK+lZFHiF8xFD55xSq9HKuXJzNYPRAwD7C2YUB9n9/2UfTuta2wjskMlwCWTk6OfXV/4RuauC1xQDKwcXpMD2AP5+Gket9AHx0YReUhCjZvtH5L9hsKtPnOJlRKXBB82tpkbNMIouGmWRZkCC8i/OkRzxeMEI2BBRsovh54oUvm6zOJuSedRAc2ixUDKl8mbUEoVTcUThLOHApRWSlpcU/tODNRgrAQE7JfxInKG6xmRydm2ZU+5OrExeh6mWnbLotPnb2kFymBQ57Iki77hE8+knZko7Lc27b35+AlFoXsfwPnJJ15dCUl1LNjlWENI0bB6dq1bqSz/QSPltsagFhU7S1ewttjZlpf2cycyCES3P/Fe82ER3QO032O2f+KZJNNKazCUnq8BRabhzfVyO/sQ6qE8iucxZXVJOld9537/2B2OZ3h0KL5oRbpNSmX/mJbCXSz+5eaMAHtNTEOvzJXz5uTzZjC4K/Jxa7nJi3AQEdxu7gUHywIIiQ64Qmw8M3+SoBAQz1Jl5XW16p/efzzi3ET41SaGjEjgEQuX3CQNaAAvoNOpSzh2WFXCy7Mi0BgJBQwvrvhV5wZnusMhqAPStYtMYJWfkl1dAHHTFL/hjsRgqKZnVNsFVJvNrHTDpyvX65erwgWnYmqCXLhiMK3iJU0fzVIuxdDKvM/D47L5AWROkfAbOcwjhW8pZHjOks7Pk7j404dV4BW11nf8YN5n50XdyE7kRfnFYw7DOi8npsFTVPGnD6sLaa2kEN0u2zy9sX6xLPq27AF8oHZfRbT2+/Z+JuZS3cftHd3Q5cFiMcAbZv2znl3wSPMbwXR/QBHJ2Smz53wivYvYssOnL/2dVlwp6vK0qiit15x2GmbLfL9VwwGvPu8l98BQ9Dd1LU4MtFsXq7uflIXOHU10ebiYsGqJsfKLtGwc5muqr4nAOgWqPcuz/s3sZkYYT921QpjCfI6N50WKcHg9PzI8sY3E1Nz2/LNvxGTaBlqlF63AXrY5cQ6zZNpxM2Yr8gYzZpjZuijXjBcM+vkjYpUfiFUH36I9a6K0rn81eyxxnNsySkjJB1S6WlZz0GQNgZDMb3ODDVbpSkfV7dcdrquJ7ojR6UVjHfqbHhqaedN//HnWM3FTHuPPn8pN9SU5/ATjwLD/gh1xRTs46ivdFPo9jkJ5QKszyNRRXOWz/xI5hLi1GlUT3QD7bxbC/gby37z3n7GvKlvCI25e2bJhdQjw28Ib6jY30zu4oZCqCF7xc7Gz9JWSfMVO+Kg7o/awr/9C8/C4X62326gTjz4wLVfd1+icv4WA0cBoebJJ6n7uAJFVJZrE7DTo2xLp+BEVxBhWfccC19g1askOJf7bKU1Wp7Dh8gNyCEmo63hovM5dR3MlYiceKEEw/gCfp9Xbh0u+WsMdQxMLuMjEai9rsBTe9Ig3cbFhEzc2YnETYO9tBK9md/NtvDOxLXHyEA4Ee6WkrKVhSc7PH6e3yIEmZG378gMrM2Y7RCPBJ2aPHvmwDZbhREoueMa2ySgw6FqfP2SC2rdU3dirTvCtrLJD7UXkbYVv07RXVnoGgZz4hw/NdrhrWnfC/PG4IW/LDNIfCibPQcq7Q7259EbVQueX0cm6gMEYvXGqWeM6L5pXY2/Td3pN8iVpXGgfHNkpgk394gZNU2fOdmtR/hWaBJUJwAADr/744AAGSQ3//07s4CXWxHVmeVYCndact9GwQiT+0o3VgIksH5vsKIC3ErO4+TZhqF3MguAwKeDEWZ8yaPutthBJggppuY9/+UDpUyxyqF9PPEHhfchdL0zkO6QkUrrDxdAACQkb+r3aldtjRTs4CjuAAAAA==' },
    bell: { w: 64, h: 66, src: 'data:image/webp;base64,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' },
    sleigh: { w: 520, h: 184, src: 'data:image/webp;base64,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' },
    logoMark: { w: 192, h: 192, src: 'data:image/webp;base64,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' },
    logoFull: { w: 512, h: 512, src: 'data:image/webp;base64,UklGRiA5AABXRUJQVlA4IBQ5AADQ/ACdASoAAgACPjEYi0OiIacR2UTQcAMEsbd9+d6F+t6UdEdSWG9wr+S/NDyOvod//yX7D/3L9mPnvsr9n++v97/93+S+Y3+k87O0vNd8w/Vf9H/bP8P/4v8P/////9s/+V/ufan+kP9F7gn8U/l392/sP+I/6H+M////4+sf2B/uf6jP5x/bf+t/gf34+Xv/c/sz7uv75/kv9V/Zf9p8gH9X/w//c7DT0CP2K//Xrkft7/3/k9/aX/5/6P/ef//6E/6R/d/+t+f//f+gD/zeoB/0OsX7Q/3X1BfGP4L/J/3f/Df77oqfb/QS/kH3d/P/3H91PzA+ePuA81/kpqC/iv8z/zH5Zf3n9veTC3T9yPUL9tvtP+y/wn4r/Ih9Z5vfOZ7gP62/73yofBa9c9gP+gf3j/sf5X8h/pq/sP+7/qPzj9x/5p/lv+x/mvgI/l/9j/5X+C/z/vjew/9zv/t7rf7Sf/8cVkf7vR6SHS0U9U27pMkf8Mx7OYP6mwf7vR6F7KioutVb6UvbFbMAsBrRFE20MWKNGjiFxt6gqLrZUMhAUVF1spjqFdiieUAokBXlfPHx97iQ01sApNDZ9PRvYbJWyoZCAoqLrZUMg6iPc57BrC5lkJ8ejOpE6D/0L4q4GNPjAiMQwp9Tn1P2f+lBrXM5kf67kU9GQ9KGQgKLkHc2k5JP3HLIRhR0kZh+tbL7/caI6x+/+pkotgNPu33jACtaeXsjp+YD/d6PQvZUVF1q1r+3dUxcovwGUmzDW+2lTaHN8z/yUep/n6IPgvQBL1vNd2reU33U600EdW4ajkH+6z1mS5EJNbp0TnfejfO9OAdH5I0K3XYci/hBjpBUW2W6HV5owdATOVJ2GYaxj5unOaPcuCnTWUKuSDsT1VtID6Bfm+4KvctAHQVJihHxmpd/7WOcU6xwFmFZokOmfBROIQHFnOCNcXbE3Vy+vPviN7Ge0CvYKxTybU/AzlkcljTw4cKD85YCEVfBbd/fxM9f1laS46S9PskRIxIjM8tCgKcV4axd1bWWTqPrjfT6hGaRLjMQ04PgLeTiUj6YjRMnjxUcN6JnFnre5y/DEIgQirQDmYeP+6mv8UiCInHVnUvaaZL5lN7v1hin3lnJBJOdG91Ik/2GR/n1JNKQ+DpARX8GMtiAg9DQy+Mwu/Lc1A4PisTqEYA/Sy0EMXAhJruSmvKa1wl1qqD8x1OTmvCS7YeXywsVkQSaNNdtTKxNDcX6hdPPlgTgSdCOQaehGVPXghNbx9tL0i9p3STuStmEnQvyS+Nt/aYGhycMqcReU2xUUrLgJ5KhgucoiVIsDgzpG0KFD4XjtxMKWifQrWPRE+d8PIVKdCVPS3Ww+xLOL5aWiYXbJ3YJIv1YVIlMKB/kGQeBIH830fetM0uYoZCAoqKJUTkThmvfvkl6K0k1DSXlhsSndIQP4X1l89l1ZOpuP29nEOyo5o/lobiTJs0NWsNsSbbV9sKV124coPupa48f/fIeq04UkPuXgpp+uLj91WcCzxW2GWxXzgnKm2b1V0t3EJkD1/IKLFaYKm29bKhkA1cFiUfqLpcQ0lv5gXjyaRRMm/7I9pIGB623+UA5wT8OGwCB5p6uo6JgqY3ZVXYlXEThzliWENPkeO5I/UgN7fetlSQn7qyC/P/ANtf3eQf0Y+PQBY1LgGNB/MTozXqG/qaxIPxH7LWArpcCcjAbDWyTefKs1Mk7BnF9F2vuQdx49I14fV4ikvdK5rUwfcHA+fL35ZmIH8yXBQcbbNuTgeDj0L8P1gtqjXUmsUCcS6CF//ZE4TaBqhqMnIifGhtTLvfjmFKidEyAP+G4IRyF886HcF2C01x9YZi9VZlrO5IaojlI5CLQsmoM6TebFnqkN/Xp7aYvNEp9j9eIoGHxqCA6Ou9QRQjaSi2F6PST+aqLdMM27/ljlTKRw7ePkj5E3DqfOimbqImiBgXVd1S5nKZDrd7xcbZKR2IJK2VDOZLgKVTaDbsJ7nhSZEjY1LqW29PNpbuPyD7uGLyDD4cIxODipySexxD6UXc6FUbEBJu1tdIhO2QOKiiHEukdhaKWsZo6Yrc4fD4YoZ7XmDBXbHv4o4eWioO5EoZCDMHsAgyVgB7AgtnQ7Z6MZsQckzAFzwI17KioutlQzkXte3Oxmhe6SrGfKSRtrBaVNEpw60SVsqGQgYLZOM/l56zNI7B9XZGfFbLSqgG0FO6aYEZBH5NgPa5/pQC+hDyrzyYEFBtjv1u5w7RzJZxsrDv9LfJjTWlSm/4db1lW50f97t/ZWFPF9HxBHzDS65yxUPMtJsYp3X3wckaHkcT1ZXlvsOneC4oaNhgKcLN5sxUz6dK2bbMLsUl838Oqf/e11Ay++4/OhZov2lfFVnfo7Pv4e8KqH2Op96VN5MRlebkLqlZUKZiWYkDMm3rdxM0niZ8s1YXmD9N5N7Y7OxOuh7uBXnMyXXaThfkQWEdncKhZO1L3YgBfdJBurDOPxvkPYbLz6VmaSPKSdNgrsJ4/rGGf/s15TWzMiFutSX92x1jGyEgmJpkuKE7/WFsbVStr++bb6S7j4pEAskKQvO4n/c4wyz7ppwThlw5hfzXRgXdy3TG8OmD7akYKFvUoKX75cICi4hh5UkIbYyjkH+QZCAoqLrZUMhAUVF1sqGQgKKi62VDIQFFRdbKhkICioutlQyEBRUXWyoZCAoqLrZUMMAAA/vlEAYUQcM1x2jyIvFzslKAVSUDyXQ0ZyXG3Q5IXpdh2g0ItJvCTqaftbtoRukaLu0pjw3C2sZNF/M4QCP1ee0H+lD2U1XGWfU36eYddaM35l2ShexKGzf1EW9rZATo9c/6GY2cQCrJAnVL8T1LHe4wABC9gADwzLWPaMS+JjvP9AH9TuBGHeBkOt4Tb7GCSULVPZ/X7txP1CXxXl/J2FUNukgj16evdNKnIs4PYKqdL4L5zmP88/jM/NIQfN/4Hwz5cxXziIxeP9syTgVfNqs1i7IE4gcMFwBi931LkD0zI5ZUozI1m6v24qVEFZfpbgL8uSPPkp0SLAW+WDASQXAMJUq8aMBGDFzItKclE78qWziayC5+541kOkCxQgrHVYHhrQS0mTAyFNWY2wHaQuYi91TXe1/cLJqUy1KRJ21hNOjMrq6ENiHwzW0bbOMTPdejyPydcl7e9quzM2fy/wGjhQEpwSFzYrUFvXyI1IkMMrwgQQAAAAHFBGBgD00ovTyVYNlj9CDW8/Ph5ON7COUBEiquj6wfukX5WHcTIyD7MeGkmjs2o4DbOQCm9ewBjJrvqJLYVdEKp5c7QGf+hLcbURHWcK2bMH9KudTctx+8KqEIHQycXpMNMdHUS8qQiW3RMWC7+2DsEQP8FHbpBKHE9gQ8MrjcO6Ex0Yvh9S/GjRJNfwLwy92zyKxi9NuOvM+BypSjj/UmsO9ylowmjhAVefPVhlWTEV2Y6+fLeml7EGAijjPH1+jYlv/OruCccP1PUZmzqBjfqRUmhJPq/pUM3xI9qPce3BCM/agtb70+HW6dA3DTfGQIoil/0YmvIHl2YIPVChD4Gs+XxoUt54NYwsmqUiM34yfNeYfXoOCLD4MNS2X2WhRRcdoTnKHXXcAEjthwUmvPjpOGBY4XU8j6Q0h1smYH1Gb5il7P9QcoAAAAAxQG59E80+au7wHIzEX1EIA4gGDQusyzg4rFsu/FF+1y39Bm9RqbjQsSWNesBSAhCEfOx7rGDmdV4x0O4VxHagMlSCPXU3JRkyRzUTlNup9xZCP6dJOZlxLI0ce00K76u7zSM98sMiEAasKOurQI3Ii6XN4OomP8m5yQ0w+uobMmNgNLhBhSMXGhNxAMlFwNStPANMKjHAeIBLZUgBYUX/yy28NYMtS0JCzKeBOWYIbmS+Kb4azThLB78wS0fzfT+Zdqo8pWocP6NjGrqtTA2iI29pLWmf1HY2+xIiKlbVYk+AdG3Hyl+JeVkX3LLTk/tTa5UscGkN+o6pVEvdrEW2xLwOAWP2OECCczikmGQkJkWhGoR2o/TphuspQzo7x3l7zsJqTE5115s9TuVmTcGDz6M4HcSXge5pciuBTJFf1IP/WTcslLd5zs/+P2Ey5lwgokJ1nHn1DiF/lHbmPdICL5r7/ot+T/bE417vyCAwaFx+LD0RDzF/4Dry8cIw61G/M/Db1f35ZeisB7zJCZTFMvtpv9sYLd3GGs2/aMUIJe3iNhHd6zblbt8RVFMyWIb7V96MeOlCUEg1KrPHsMii//GS9Yi1///tpXv8x6bEd1056vF/DAk2vutvDG33DdBfymbx66jbM3sI+fHBaegjN4ls0GDDHGiSOa+wN7etd7JnTY0ktb+OK3pnQ4bYe7v5fhXSD6oVAgbWYxU2xAaEYrdbLho7ZtqZd6zO99iUd0/VBYklf7ragU9P2+O1884J/wrqdZz5JZQA8phsTD0OQxNZY4urY3gZ+4YBywrQhbVMHegz8y0tVL7qZP6GGX+NHXXtD73ll2J5aH8i++tig5VrzCYy+lcAAEJh4cQSEcoKZFXk3/UhzQKucdzMdYJ5GqSBTQ7T9C0ZcnNhI8vk1+nq0G+B+/psOTt5Wy1z3eHqGqQZUV6AtK+JZc69CatgA8IJn38aB47AMpEWmN9ZZZP80Oqxt1AKaT7SFVdn4Alf5ZkWB/7i4lLPa6ozu64jaoOuMR1DuWAv3rioNxYbfiVN6cLDbK9u/savkgM7QRcFYwngITU+h7/PoQJjYECB4oo14sNHoN0WvT7wtGePbNGUsW3jILLPgFHnd81GZHfW6e67kbwIuObHEXce+VMkhsZJO4ncmgmJeuI0w2fr9P57PFUqgOsbIbfT2VDsTBA6Dqo62IZ/A3K3+E0cz5fdfJK0UJ5O5TACmqe9vaLpnGbyAu3Q8UVTE/B05lsC3N7C1/Z0wjSl1V6cmaCiPjGiYaU9GfkYdPZbHtYNagUrSLaIFpLoLT0a4rG6JlURCyf+9owwHNN0L0GZEzW0bvnFZSqwHsa9Mf7UM6FqjQSZkFAglV36vVUiTeXfgca0F2lKrh0PkiwADaemrYycY5toT4a0YJH69TvhzsYki+6aZiVi//IA+Eygf34fFLvL9Goc27/aatq2nkj5o6Oo5lMKykGfvVJrzZd1N3TY8TCFY/mw3afj4rk2ID+GnRDlEVD4Vx/wls2s2bfFbpeqnfTP3EarYvnMGNZ0IBX/CZ/+NNmxvSY4JvimF/zI1KyRcyUWnywuntJ+XjUpV0dzTalBLuukR5SD94LG/6oVatib+wjSurPDdbX4Gx31M08ZKKzeYVJPyXEk6I4MyV2LyrO4LPpxrDSUUWuLjQD2TwDi2I5C6xh+2rvB+kuwQirX1ynTh7pwupWwgViEybbjIZA25gmnmLRWeJieznPFJVzi3jVraXm95vDFohAX90cY7NG8nxMJ15cqeIcgB5JvGMnn7cdUU0ZjSTm3BSMiEwsp9+aguj/yeEKNsVuIHDVMJH0k0LOc2K/t1vz4F2S3jqFPMeIQgEUwBTDyWEf05khw194jaIxhajkmIEs0Edu6fGoVL/OUupDLS6eqSossp6agJA/3W5CnD1CUExntcdcgKu7HTXdsekwaKR6mB9MiCf/J6XOLlr2qEigban4R3kTK3DaoBwqEXNmegseadBHqhwBO/DFVpXZbVrQOWCFLBvX1oViNvrFHlVznVrNueqwKvFI5nuRiEWLACVlLEWv3zuZnoLiJif6GTjH7t4AAC+xfg36jeeBMxtzrN39zOTFpbGVdYeZbN4oUtdLh64T2uny9FdtaTVBDm7PddkjGD2fjudcN8LiGytZ3Pa0NZRXCAEiUegxe9TZUmN3Nc3oBgj1KCyiLFeMWkBomGR2u/g8fMirSFwr7kviFU3dHHxPaAGX8AsJNYl6NxzGWbQ8kGvVkakUkVzUdB1uUGc/EvrFAGWkCQN9d/rblVmrDWHt5b9pfux89eGN4XocvIIPUdT6L7rnyi5NOTsQePhLLRjeZEV+2w0aG8VLlkf2GelBMU4hEB24ahnjzqxBlrbivnTBVsKtq7hu+7d4D1R6hE7w2Pm0dEI6vljHMLQYELjm+OuWLymeDhmG7LjVpuPQbAAEAbxTo1ThWnp2xoXPegkX5s5LHtAQrvqLaGxoQBi9hMhcvaBTVj3REPmboXR9VPRDS23IuE2C2LBEJR3wDYjcoXSC+hW+dtEte7rUhlQLCJWDz+ZpatWLzbWEQrjdZ78xptkjK4Ixxz0Iv+Q15gnROzNGqhqSGxpBkjYk8Ejn5IdC2spaHieuUoL3bzYR5PXQNsBVdrtTth76HxRgx/26v1BVTS4AEzIAAAAAOOgs149FsEU/UVqB6i+iDu0C/dca5pt53wRm+ggOADxuta2UKldmJPBGJ0gIt7PVFFCZqNPA1Ah1Mcfk0Yai2Jk62jzCpyaqPIU0XnpoWq/gDaUhxKizQYzVVSJgPayYSo7oA18zBma+b2fpsq3rTRX/SkRtN3T9+s1UHDUeBknWqSjVOotk/jnkAdW6Hho3znc9wTXGtgyunk3WToBt1UgzKIwBVELzrsamZ26MtLLk9BPNskJHykEBK6t+QvMIf36pUgXW57vPar839gqftWfXkUvEm9oyE0IofhYM/sCpIMEhf81f5SdxCR+m0xY+veh9YT5V7JdHuJDZHEoiTm2omXWZWHhps6S/J+FGErxaEVsp5aLpq4X4Fw/0uTmUjR02VvVxW14/TegWVoVn8Yz3TzKp0laUTu9CFNPTAtRkFISpQAoLRmZlXmqwKys6QbNJmXOtEQN0lBeFzW7GHNJtTv6A9S13x8tEX3IvjWPGSijWy/WLwOkihOnATGDBXYvl1zquMEUGotiJuQjUFNRpSSYsBUvXqiFTeTJlmW1SpCGg9pv4h6sX3TpNzg1fF8lfssULfxL+0SPvQ/QvRtiuKQMKUw3VvJD8edlo4Vh/8RwLF18D/8o55I3wWSL3z6T5am4MaEbAdrQIatLU8EreT4Crat6L4pZKmKGQGo6NHb7RqPK4QyRo03JPEZ0Xb9bMJnBMb66+nHGQjJJHw+5myKuC5GKJaOXF7KsERHcJLTR9sQ/nN7jtrRnehPmZM4gyMaiJgSHscmU7QEQj2+RafIHOgG3K7iDE4whSWRg9BKxBKH3fMYR4bYqobcoZ8pqfHfXeh6N2y7srKg0mUZOFJPSuoH7XS56qYPDxeQBDuD6Xb+hO7CPdtHAivEZfvgE5NxsIgIgoAdJymo1U7ous4zGPv1//6nbfkbi9GX0Chz0rxgwOCIWWI06OdDNAAhyycej7kBUar55onnVA1PLLSBkwmNeOWPEUNiHKJAZ3oTM2I3wlGpFFSWmJ4s3eh6a6mkxS/7LobyW5egkg2EFgbFPZIrCOhN97gCTFmHevmQ6S7a6o1UEDYv3n18Yz7JzQp5JdmFXxLQoqaS4lsV5+iGpGrTHkQpAQoWbguppG+e9JvlPJJ6Ddlw5NMHjhXlEQnlQIdzQUG7jTGjwboViZeSVcMGmO5Z9Sapsq/Q3c8loB9PC/BGrm6UejcQzb5WyUcw4oyVepQHKBQqOgH/4/pR4xJDHfyHitjzVkqzkhR/OnVoDQIYLXmoRQM5csZkmlARFqfVsYCcu0XTSqtAHhvGL2rB0ckMMe463AODf8WIHTfZkW1DQePK/dxygcIWVym11IwmNNl1bVu6x7mOow0o2zzcwMiNv4Zjnf5bJVZWNYfZbGIHBKZlvlJUbYVsOZoS1w4IP3iFfKzcmn0mYUl0+yHNPwN/PGT9KOPh5dOg3oL8/zRSCWr5fKcuCnTg/nsuEOxrR7RRsfPAnI1v50d5AjG3s7Anw2Gyqdc/ZzyUAlH4QjF67uQ4ZRvQeGDzP19dEb7/QwHkgYqvhVmCnayGzO9P8smgnLLDN9+NHkOsBb9pe1goWZy8RS+W4gT+v/r6VbeNoddS8z3tS5blp1BwtRZ1QIb3TB/kXfIgnzxe/wZrecufq8o1qK5yZ1ulqSKwPpiG87OczY9lJzfOqhPrmwWEZUB/n15dxWtK+oepNflIrBbFZolWAawMzg6ylLQQlAicwnXOyaDjEd6Z+vMJhWs+FetkvrbSP1d7ms1i0QsdnPLmYe0Fq7OTDRgnwYSZJw45CdTZuP1YBsnXf+kh6ig6hU9a5baboJMaapOW9FsymWc3buXH6/Qh/XXsjpCAUyUwTxzDI53M9NHZ0rVDMXRBRoryaP0oHTzU5QKL915NLWUgZXeO1thAriKIb8YDzqRsdHE7E2Bx+4tupJ1XHWyOiwh8i+xBcUa8PRZUdz8lfe8ky6c1+x+kWGaKDW/NGqQ94AmttWNDcOgBdnYObheVRH3wmjyyv/fqqsPsnOI3Yk+VsCKbUTMztm1KMZRPV71ehKRQ477CpyfdoRj+zlMR38RjJXXaJgZ14rRC6HlH3gSAg8kBi/8uSwjpVdZuz/ErMhU0pdfY5/X+Llq/nYojyHk4GEsBeNfLNY1WmzUVUDuPeDVfTqTB8kH3Nu96GaE6cYvcQoCWpFK27Hmp/IlZ/Ab705i9iWQ+vML03GzUzld9IpWZpUN0mWbk0puJShNjTHyqfSyC7BvLSMfO31NgE88I17lTHZ/hdxgkxLyfRItcowBLjcg1Wq0Nc4pG8rbdnku3UwIzyldDK6fPaZ+3dJbuqqTlIDKGNlsQ3AYwfHpMvy9fRN4hm8KHHRHQm6EpUpBl/oLG8GgBoCrMpyeoY81W8GCFtqU/f/7/nM8Y7GBabAC1pOjZPygxIw2PmOX/XFGJNNfJu5/zi9Z404m9CLApOOE0JbyvarHRUpXSSRQuSSop1x3CA7oaKhrY4/OL51gPfvrbA38B/brm+yzQQDc3wYvOFFGYaTjmuag6YlENoozK+AT9lGllH99olRFtDF2FLXFaLFV9mM7mitH0aVLUcafh8OWazrhWdpEzqVFaexf0JBdIkGfheUuk3MmeRi4YZfgMb5Bp9hPDknSdtCdBTWg+rm7aBE9TXF0IgCFD1gWpg9LQAckvRXuaCFUlCQ/MvfsOYHeFRj/18UuDOpvFOiO3YfewKvmUol92RHTx1je78xuBIj/gnXiv9Rilxa2qSbn+IQAANdrBuwwrUg71FUPanpDhTc7KUnnmAC9v+O4jIONrdYBB3BsOauN4O2ye7Fqg/RRROjNiHamAhVLA6NuiSRiGlSH8NeY9KZ+mgNrBlDW+LcRyf+/LTVs3rW3/RAFaShPHYWfNCqHN1bRXW+JcgeQxgGywQupqNkdFs7KWvSoCAPO4LR6k2wUx36tSpNFZoyhaICB+Lw3HsCD4rgxM7P1785k0A3OlD/+QG0vwpKh8z7InZ3LWCUTYv5/nVhpHA43W7M5/MHMii+amTzmV7U9SGew7gy/HX+OcmSI/qy13+l3sZO2HYPZbpD2kSTFxm+7cTiOz87AcYQPb1euox/w9XD2fLap4sZIe2svc8JXpHRng6z1d72ntZDP9Dh6brHmhM6W5q6eYXZK6Wuym4CSXxDzeo495C+Yd2iSVuk+Nnl5Aeha+FrmcGMtjzfFODbgcKd4vV/RoOY+l/JUGCb+PEDtZf1vbzNi0SuF4ty5hvS2YsiJKVSTvIh6r/aL/Egqdzbuzb/t60XrT9j+iXuPyZjujBoZ7kNo15dFsBeY1qp94wFdxT4JlnOdWlOfozNkVXxsK62mjWkcA+LS9swAu1eDhcEA4oAku1ija9Qv60Cp3k8XFMg8nsKHDeD7ijIDRLK1G/TFbO0KOCAWOpL/L31ZDjtdu/1UuYb+sTpPgFGWSHfERgksWIMEwvozx8OxtNK8fSqKm5v5uVvJzA5BswZ2Y/26wXo9jrw+GRkEo4GFB8c//Sb6yCvp5A/FRQBhm5fuUX076zVmVFfLLflYTC9STVletHBOkjrvJJWWC4HSWDJkbIvLjWiJylijiBqG1nNELfgwC/OTtpT64O6XpTEK/Z8QC5dZJPiqdqSUKdeerFeLT0viWAXawcXsgu5Jz0QXwufxwfTcxVV5ITOs3N5Ac2rZMg9YjcsJhHK5pqaPUN68QJIctQSi0NDDPyhJLvPMoFgO6Ab94kmYV5HDGtVdk0ayX3bMAyN126OlN3J7iM5sDLrnPt2eTMbMdCh3ZJX4qDnS6e/ptMM+FzyiTJpbfM43QGgMG6YwXK8QV7QpjvDmovre05BXcDBOfSdEKwGUMHj1P1l1+9unwQFeV9Ak6cAlFetGfCHt7RXKZJ1jL1Ozthy99UIUutRZyElX8ND02YelCX30RHx2NlpCSLhVMcSjmTV4j8aj/otEqUfDwsazWWXuoeGM1wZ7Hy3QYIZ9vbf3lsEITI+HH5TnetfIyGCpzzAw5T+15FGhGmZIW0tjnqZjgWjSI9KYFLOUMD9WbxPFEauhs/C5dAaf6E7dq/PADkAk3C/tNtk3260+V0rWc6LSwBoiWKdio4MJREDyDbW9LwqoAFwR2fONGhOE0AwixEs8zJvFt4HzqEPF8s9RFN6IdACVNNU8peZj3QMJhVyGp3Fr26WKW1SSJSOG74ZI8gKaKPkY5Or5dHm+P224bUyDzqqniRsS52hXIoe4g1nLgVp/NDH1Ca1dxOFP5pLRlaLfjgmKlkjCiKOPoiP4V+/owU28RbNe4adSNHATar8k5Gp0voxldaXC0dW9YMvvoH8bZewJt6/ELhlGnu7lUK40TJwYAvZCCkG0ompnUZa6CPL74BCZBqEldrvDOSzJ+ha5Whj7U8G1Gnzdc9b8s069CpyqCKwRh/tVSIX4+ZxdCbL/EBy1BDLQ3zETu/sRvFw7aEVWlP2XPBps+vUPjzjvEMOhfvFutJJtTbzHmTeFEo4tpMkbjRp+vL5oUB5dTlVhHyy8zN/D2S0/NM+IJa97B1WtI4rOo3gKRHE+bvPbwM+tIofXVRVgFSuHYeQSbmNaehsk6qFRSC4WVZKQyCO93A+xkIsES6UwyON33LNTbuTeg1FTl7gU0Ynhv9WgdSND5X2JptnbuCgj+gxYIZe+Wxh0gfvR0Jpv6LlaU9VJkmBlyHodHUtcjHDYrNmx5N7T1QZOX9/OJDwGpY/fRAHPIHInwi9cGnZqboGK/qgdAjfr3fXik1T0OZeEnsHijXtn8qqxZDe0QBablQULpy2UxIK9Lt2PmCREka3xo0hD4JGs4cNWKz7fksXHhxGzBFntXOLgQMnl6HJ1+Y1g+07ZK/8/GDs1F3hvs6ZuMvbs+ZgfIuFLg/5DiN1QHMxhl8h7pEkPWsrX6AbiKp1VW/NyOAxUwBfI35NCnOPhocdEtv+RHutj1l2C7a2PrwQNR4vlHMCjY4JnnYc9levROHl5iSHNIKIOSNIY2jpX73BsTkgY3bzOIF0ABzpf42UQMxI2nMGUbQ0540XND0XDA1w++BhNFgTcbF+jNAgwsWP/sUusMEYK1a6wFrldyVYFjBRb5qDOUzNe40my48PSbdNeK3nvjWSvM6AlDnNtdQv1gZ6OLR2lO6C799XqS3mm/0QujkNc9bgDtHr0JFEleYfHO18F3WRme/e8evViOWxBj16StHCzmgXTD9Gm54Mt99am4tg6a/5FwLVTmQieSkQwmEnxGxHIuDa4X636OPIA97T7DXB2Ggt+debkC14s5IfrnAclrYrgJsohAEoG1lcfgdZqtlZJUZ+6dQXb/0whJ8/yj55FSvY4GB1xSZYy3PzPlsjElJNoZxv7pJ/7RfqXSb94A/0fovZZRl42SYEKNAQu/BQWGUMiQ65h8XSiZxNQrALgWlnxgp2cWORJH8d1DWE0yQbezFpXhEUlzLBjrbguuoadwQ4cX4cHSb+c0XgIcH9AmCQWcCPbHFXKtcP+k0Md4/PwK+duruOjSiZwYrOLFeTYrNir1F8kbbsba1geOR4dV3wI38UW2rifTBuFqK4FktzCrQiR1BF1PdkXDdY1bN5AAsgbZKEZbb7lKRFpGxPToG3cBJwZaM3ku7IbA01zJ7jyQHH5DNx8Z+jOsKUzYnwp376OFerUAFTl6ib26Pjc33Q+hQteOIKVq7a6y6p4b4FllHRZoxC/MaKgh0vqa/EvNhAbdE7xNfdLEJeSNbKZmWGyzDIJG5qVTHgE+510ZJenICB7oeTW4LM23JwSRlyLQarvuIkbQ+T+upCI9QxVrMh6uSsjjtEabb8t9cwycAKR18fvI+xJV3kUDZNwLYftyMhOeRoFGGPwZxudLGYE74Cew8beyddyzfKKqea+LwKSvfvYkceuXis5jF85WBUg6paWdYlrPmRPPx+vFtmxzzvMOjVCAAfJ5OuhOBFpRunRW9RH40Y3+8tovffe23Uk91cWNMou2i6ucKc0W4mLAlySXalMFmHqkEcbtVX56rdp6tJi+6jZ/sK5lezMkftoAQVeLeh0stHWgvKKO4VHUD9ZteVzTPuFQa7Ja+teC1195mq9FrLtYgrUwncojxKGPql4oCkcybgVpSkY1ZY7VnZPEWELwxHCn+3hFXAeBN+bYAu5Auzsb96Lx9fWBFpmhGTQ5ew54/hAhBq1WzWn3jZGWE8at2sP3e8TicXy9bS7GjGNGFOdXCg28lAfY5iNDHlWW1yP4GFnpn2+K7edXXMXubm1s1ILrC6fADCNS1MaMKRVrlAROdxp07D0ARpTHFbZ1kw3b6riPa9t5tJU4bihQOurk2Rb5a5uJRuhZjQhpzzzu1xwMkOnzs8k8lFu14I6/qHmjXg2CBcNRreWMLhUar0kZhk7niGhJuhbWhDzzUAAJ+hAsiGZedE8+q5RW1Y+Y1a9O8mUePbqbsAE/IjnQjxF/iKF0VjR38n3Cf/gtSgFMbzswex8BHKNFU4K0O/IO7kje+0kpKK1CNnupW3PlDtMeLTxZl8Sk5a0a4d+bUNgLZWBj6SCq+SvIm8CwI3NVlJADcBkAwJ5x5vvgMe86Ck3N9ek2DvhGCn2TX7B54oMA9+xSNs1IJKGiyDMujIkjUhQjvEAWbU7rfOBPWo7XuRtTs6ja/VgT0vmGEeBsoVS6CpmKG/yf6dgpx2SsCvn+jFB0u+51wKox/aZ7MMYr2ULOl9Aj9K1+MhDWJiG+Pg3RcRbRkem6Gtad+HX14EZD2FAbhoRpitV64VzsG0rVHrSAkLHnHoogMG0/V1fdZnhG3s4V1exr1i4bfbfeaIiMlFOV8sIjOBdOJtI8FbDn982rEggbBt3WFSZRQZssIUYxwvCF4cylKme0lUpe4DalSYMyshof9mRAcdZsAtVnJgWozNUXRpnDYp/fLX46r0hcrsAKp7dxr+CrSKBv/qt3S8OOVN3Udtwstx7ZPZLeHD3CwaIqUwEDiQ+QjjEZ8AY55eCmWOcAYrT6BeJy/8JrBeEdS8zfp2Au7fpKRDFEjqEjeYZcuRNoZwdgTV8Eceg8MGdwSGgw4zYi2AiNjVVhwlEZX6QoFmWc92TmMpP2wntnBNzG8inzm/lRb4Pn55QQVzCct/xJEUiMXy1vFKPZSfL77TB9l/SQrPhGJxegOEZS0/vZEgFWFy54SlyrUamJBKF5i0n7EErj0dpDvcXSzQX4VXAmhlT4BGlp+C4+kGekQmFQF9ckSvPTbeVmDSLRGb4VTqDq1kYALAI9v1DFZdHmeMKvcXtCvqcA+mSLrUqTLiilbuO8SU0ozIyQSNtGtHV4jVWvKF52t7uhiP8VwcUHJuW/MqdsLiPs9QFAovcWE2vJUFd7f5+7L8kCNPkzkSP9DlVKaVMWlY0fzwY4x5b9NNNFsgJEgfGjLxihGV45TbUDs6mKV543gkdHA8dQKGRTvy70fju5Nj8vbDeG+8H5X0+yPYfMZxQjZbVqIPEpUYmxIm39TSRbLtOHjhdzymqkBpRG8osN9TmqZSzkYH9MNq0axCgAGgOafsYHk1LaWxqFaqWMEGk2c2xVGUfYuQjX7afA2s8G4g1WZee55z5kT56edFdTyzR6Hjur/4NyEuSQw+8IZ8RkgW87C9b9ii8q5EwEdLs0YjepnhSwGDcYpxj9MiHeT1od9mDIdQGiQ4G12hHENwxcFg4SEucQgf7kj+cAGWa1MvYhHXAOLxUrnHmm7CN0/2oLlAklLOVY/HTEDqC+mwxVY+uCAJegiGEW5znVLD2UXNsTmDUMKKr/XGLIixvk8ijAGv803Mwtipm/6OkJVdUbfJ1u6u935ezrI7NLegZ2qKcZxbqvJIAf0uleRFznBWhiDTVZOkMg8A7xXD2zeyeRYlp4iwC+p2SgMcrYEH/wfaW7j0bjiLC44xJ12V/5w+Fzdjw77q97bBVXzl5rHsPaYxgMT36d7Ql6LgOqIe3Knh9Tb66bVf3iSIBnpudC5JRPweG3ASJRNucQF0qJZfW1mxpLMppntC3M4ipGkaQsAAxDJKz2QHPFo4jVBtUSelUB18zLiiNk/y08VkzxaAw/qxC/MHh6UnlXPdrs4sjBmcS3mNkdyZDn1Eg25gzApmURe4zKgsyJvkJFfZQ4wCnCoUiyRlaoQb7ajEiZZDNTxTapFg9jlTjA1kBpi7xRXl9A9UaBkRSAcl89Jbjkn9N7DlZRsAGbk+Exd6lcR75QJXqOCJnHFHlENRD4Q5EyU0ELao75+knET96cm15FuH3/bLp0kBTghBruvF4E0iZFDMpwvidowSqGcIDToJJUV95C0iyVkWBKJJDMpQ0CzKj8//pK5qCP7lO2YdjiRdxXIG+sMEwoBrv7F/A0iOlEgjejIVEpiCrMLcH9NVa27/c7X4HCs2en6obFI4PSNeMRovoaWKuzKAhF92vy1ri8IXIEXlzj50DPJb6SNjyJ4u1QRRsZDk0htLUkYXXeJBik5Cn1rpRb7XgrZddlFf420r/oUb0v8Q4ZC69tfZ7kjmvwpdqf0wAAEaT8zY8Exw6ULHHsOMSn7XfykEtHd0wduzoZ+Up+l59cduoHKamgJDD7hhiPMxxvCQ1F1/dk1JndSrVvGb70IAFnqCmdkxpaZxeLVveWQ92YiKLzlD811M5XA6NIYMQmge/6tQF4rJ1drPltvRKDoN7Sz7vgNA/nh67GBBd5D8kLiz4QEsaJ+hYYyQzWHWffPkQRA1T8QpIVeMThNDKlIKpR7rXwRTIP+Cw+/itncBDWsHq5fHgc1PLENhbSscd87LCvI8ZbDo2mTOPRORjxt1xAO4xhK+pfiNOvxaB1DdmhXknfWlA3b9MTUsgSRB84pYK4ykQACAhPL+neU3uQ2P6P5ZzHcvucgjymVNpviCwOiZhfDciFusJOzeaEW/ijSR/zrHYC8BXUiVRyZo8ELtv2gLPrrflKJQuh3GMfE4KIQbhfeeZs6+VkG7n6ZzC9VdV7S7vagOqFSGbWWEWiunoQnaKXLqvLAZqaodsj/3Vz1YExoHMihPOo4E2ayPmemzV75qNJdljTNgh5blCFzz48+4XsNAx9vx6mwygA06NMmc5dIkdoH1Tv1anr0O+6QsD/R4kP8BbZERRPwC0BP1tVpBl1waiBa9g3pjzz6ypkTw4gGoD1ICAtG/MxberLp1aDN3XvH0ePV07psiDTINEO8cFrfI7SbI5V2YKBNrdC0RhpFKBIKtfd+rv0xVqFwkdMVF9jdjr+oiJj/dRvxgLT+RslV6VlV3w7tKpAeE/jGK5JuOjIa7CJ709spH2nnfRIinsEQTL+XpBB9Fr9ptNrsfN0ByEeO75iqQR3bL1MHR0eZmABQe8xxu8kmxjqv+fu6M1CULlOAHwO2G+xcLP/mceUJ1AAAAAAAQOSKljBrtskOQhP8X8T3zcAM6y60tjt47X1vwCjXtB8WzNPyhWNTF5jWbFJjw/KgqVbrJ0QYmJN7LIhOvJPpfmY1HcwWXi05Ttd9xGrHQ3D1ZdB8l88VLNiLgm7wJtZvtm5cdHZ3r3Dzh1OhyKwEPgQ6o4liEj20RWBRSRBYwjpTaouXdKEYIXXaPKW1tIeq4zPwlKLNDDRieclz292OZipRPyl5+Bq/b7tbQFEDDKYDgclphQyDirWjDoFFYhEU4uycqhg82i+Yd7a57ufyAAACTrcY30RY0ixCxp0HNd/gcDup7ZKXJQtmgO40kDtNjhPjRXxK1/90DUZUQu8AvzHWuAVxA/Jf66SzppvC8SMAB4IBOAQ56ijCW4RrmjTTo5gLyClh/L7LdX7gUfWkQ3rJKY+kJgJJ82ng9+Wz3qJv2aOr9tttt42QF93rkaEzYiSp4d4otIAllWK3ME7VHgy3349AO50XQYAaS5Hm4EJcr0xQnuc4MUnOdcMmvvK328PofRIY/U/EZEBddL8no2mIC66X5PPoAD0gD1TIHLVPiC6tXmxEzKPsfoNYAVvg7RjY0gW004p5fW6Gd+qlY9evuVmeE/AImBBUrx+RdVXfr9HiRFDnWytSyHS1HN/+fT/D7aJ//LcouZmyiZvD7X/xKzm1flcQcbCZRsfrV/Z1b5B9ZSlmPhpbNEYf3Mn1HPs8dbleJQEtWwr+NaWAo+JUFOwgKZIntV1Nr07hTlxSjalPVOPlmOvwSnqccyLs/+djUT9G+CaJibrB5kjHJXkUhO7+AfocVdjxdYBaad3R4lEtCJfVpTQUX1EbchgnfPR40HcKN+HWKOKMnZamTJqWsndq8wPU28e/njjAj1nc0b1AJHfRPequ2xfXZVuc0dFOd+LRSvr2bN6ouor+YUs4I0ZR9edOcN+1eZMoak1uHMhlGRVV8FNwR1c02y4WQFCJZKQrdQboj5Ac/THxJRtFcprOXSk6j0blEIF92ErKUsx9v8ks3ZYukB/55WyprNWbaNZvh2v6n/po6x/33zccUwXilyVunRcaLW1P1ZulZIl728g9v5N4i3K3GVoKb0eBWZj2WMYWw0mmUw5bc/k/J4hygrDdI3o+RRkqPoFfnYVq8KSBe1XY3a4Lvawng2X9xUkA1K48hdNmEuxAJc+THdEzvnFK2KP569/45/i2GE9FMBFNYcvXQQJiqMUd4QV3XncU/9g7RMnJVO9FYZpLsrjPpQc7Nv/178lIDgn0zVTEQppotnQ/a5XuxTLtNSIjLNIdKqxAWrNNJlFd3ZXO+9uIah5teI+c6p6sufZCRbVqqq4n8r+7WZQdEWxnxzwoXl7J+1yHy/uOmcOjw6npE4KRhGCeRmn3HMMpeOgpF3HK4SORAGJgaXRCQrC90BemMpZPCjsCqDHC47UeNhnF2D+5WXQv9ja+8DsFfRdoTipW4EDJkxEdB1k2nn5POsjNo7Aogf0Gb1SZ+vWP5WyAouj94vuielwc7wxAoTKpsZHNSsmKh81Cz3shX/MasXRNJKBXe+saNdBxzyIH3ReTTWSkPntt9Pm+cBmSzJafVk3CkyKIQTUtg3p5Q6VUVxts7qh67IJipS8KtmGEjx35MOilfRqasZ+MRjd+1OOB21E9+aeeq2eXtqDu4k5V/AdFfA6hlE7Axa0p8CJiQlIHDnkQf4FUPUuvaoB3MMCxDwViyVh+vLowznQFCe7hSwfhJTpX7m5dUmQgXr+IpwjHCsyqP1++Ff/Cu+rScu5W3tiHxPrZAO6xacOTIN09ORXhoW5AxE1V9UKRboRMs+OtM0+qaajJc3KtOGyyoOcUX6OM89TgEYsQpVZlYDikkYjksYZpZJB7D1XFU/iIvMP9XguczJTioUTDSBIwCcGg+GldXVppmrw/n2Bay3zfALVVUZCidn6/fcrXAlM1m4mvSnQohM1/ryP0iJAMNy+G5wZhApOanXxf8YjOlD0WD2S/6TGOMUPwfI+CF8f0fAaOPxP7oP/9UNE2x/O6LNVUVc2d+wAlA/J1rLrPO8/z2VwKoay+7Psqgqwr0wEN/2L8PHVGlPOThnv9Baku/gRBnYJ43yvJl36h7E4lRUHq0BP/Q+P/Q55U5No7QWtkM0AFEL04mig8l/FKoMtYeFh7HP38/o3kNXjXSSH/BSMuJG0yAq7s8mA558xmWnypWKfPQC8ViN3h9tWrYWciWM6qUl7YvIb4FcxDYEjwn9Pnq5rkfSLpOtP/vajb2+lLZzXe5PP0Qt7BJW3tZqBAndnNlqfPUpEWsFTg9zhnvOcJEUtYf4s+ERFUduQ030CRltJHPqz3kgHtVpCROZ+EY9UrC+nxDvsV5EVcrzdFzZmP7RnjTJEAXRtyWLxgQ6ZrqjYpbTz806PCRA2IU02HuP+ny7FmMHmSbEGOdSzlCAHn0WZQDur7/Oljcuk394SvwUslFGeENfd8VVkRyN+W/yt0Tn4Rrv8+wtSkJs0ergwBRA4dxhcd5+emqRYGLasgqPfTqqzgpOPtf1Lmd8s57ZmBmkCIKi6OgDUtxft0Z/4J1y5r2bsXFQATGAx1PtGbm9hToenk4kqRCpc24YsIPK38j/NYITGdVexjAHElpJqfvFP1+BSXh5agvWZzUWoXfZpAKveCsmfwMjwVZCKTyjlYZkNYptefC0udMaL6h7HOL2IVdL2l1agIIm5CwWtiIlBBgUu5lq3k4IDjHWgpOXRMY5WgrEZ4naK9Zlm92DRIHUSPsKDfRrHuOjfhjw5jPq1DsRRH41DNQTwJ35R+VyxV7E7JK6jmT2WKs58wZ47eIQQUrTAXrSVZIEL6KNzyY913FRjVziQWlP/RbmEnfxsVaYWcF5BbXQM+/Vnzbj77N/vVnkFmyUKTkgzOTEP01hMnC8EYHVAE4nG579yh3d54ZHWbAZGFJMfYl0accDYDsbC4+sI6npT0G7OcDZEOktnydX+5jpA1TdAHBx43SAMR3hIT79Kg2k6z4bm+a5PvJHLU6CrT6JQYgVxDHaKWnvm4okfSY7bIyC7IGCjk2bL61y4Zpv9nEXRorUlkwLmt07xMZtRY9SSXpBtZiYKLx/ZfbEv6iO/WRAjaZUfznz66HEFAdKkEONX3FyjOYOy4tByg3ubvwVAFOLp17S0PMhwXuAT296j3feleQlKUKissDf7xvRS7AdlrY5PYl6Bu5+KKBu1Mv/zNMig3GOms8oKP+MX4w6w9bMKP37SCu/tjfCxJqu9VsLUWGg64vPRR/I91sY96iETD4HML5mK5J8ktFhrkUZCYym/8DckYCbVRNfYsW+JrvzS+O21WEYoyS9Hu+wVMyZyKCjBWoHkqfJg1/rZ/COPnncln+X6akX44kWqrwx8bmTMs59qAawKGPZ9TQWEja79YFI+bJ0UViSxAKVgNPM0fDG0l558ymsXimRBGWQiVqM3SEBcujc2dkKu8N/+UrPTqcu0RJIzJ13QTk7vzTHbAiSDoDV5PIP9RhQv1PtFLFpRXi0RdBXtH3dU1LvRVQdPLqixYbxSSAaz3s0fXiFzIiaSoHyHozLI9bnIizAcdiOGq4hVXH/ofwfhiHsChSPiovN1cAfLiURtleQOnDKCC+tEVzodeIluYeQkJCWIPPsKlcbkn9unlzVtfAfY+V8gtEs8cZc5gvE1kyqcEvVAcCeSZlFZAAAAAAAAAAACjNzdKALXhe8XCEnRsOgvw6CNSIAAAAAAAAAAAAAAAAAA==' }
  };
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
  // Illustration Gemini (seasonal/christmas-art.js)
  function pic(name) { var a = IPTV.xmasArt[name]; return '<img alt="" width="' + a.w + '" height="' + a.h + '" src="' + a.src + '">'; }
  function crystal(color, w) {
    var arm = '<path d="M0 0V-10M0-6l-3-3M0-6l3-3M0-3l-2-2M0-3l2-2" />', g = '';
    for (var a = 0; a < 360; a += 60) g += '<g transform="rotate(' + a + ')">' + arm + '</g>';
    return '<svg viewBox="-12 -12 24 24" xmlns="http://www.w3.org/2000/svg"><g fill="none" stroke="' + color + '" stroke-width="' + w + '" stroke-linecap="round">' + g + '</g></svg>';
  }
  var FLAKE = crystal('#eaf7ff', 1.8);
  var SPARK = '<svg viewBox="-12 -12 24 24" xmlns="http://www.w3.org/2000/svg"><path d="M0-12C1.5-3 3-1.500 12 0 3 1.500 1.500 3 0 12-1.500 3-3 1.500-12 0-3-1.500-1.500-3 0-12z" fill="#ffe9a3"/></svg>';
  function starSvg() {
    var id = 'xs' + (++uid);
    return '<svg viewBox="0 0 320 60" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="' + id + '" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="280" y2="0">' +
      '<stop offset="0" stop-color="#ffd76a" stop-opacity="0"/><stop offset="1" stop-color="#fff3c4"/></linearGradient></defs>' +
      '<path d="M0 30L282 22v16z" fill="url(#' + id + ')"/><path d="M60 17L270 27M90 45L270 34" stroke="url(#' + id + ')" stroke-width="2" fill="none"/>' +
      '<circle cx="288" cy="30" r="28" fill="#ffd76a" opacity=".18"/><circle cx="288" cy="30" r="17" fill="#ffd76a" opacity=".3"/>' +
      '<path d="M288 6c2.500 17 7 21.500 24 24-17 2.500-21.500 7-24 24-2.500-17-7-21.500-24-24 17-2.500 21.500-7 24-24z" fill="#fffbe6"/></svg>';
  }
  // Congère statique en bas d'écran
  var DRIFT = '<svg viewBox="0 0 1920 40" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">' +
    '<path d="M0 40V18C120 4 210 30 340 27s190-17 320-8 210 20 350 12 220-24 370-14 190 22 300 12 170-26 240-20v31z" fill="#eaf4ff" opacity=".2"/>' +
    '<path d="M0 40V30c150-12 260 12 420 4s270-10 420 0 300 8 460-4 260 2 380 4 180-12 240-10v16z" fill="#fff" opacity=".32"/></svg>';

  function svgEl(cls, svg) { var e = document.createElement('span'); e.className = cls; e.innerHTML = svg; return e; }
  function makeHat() {
    var h = svgEl('xmas-hat', pic('hat'));
    h.appendChild(svgEl('xmas-pom', pic('pom')));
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
  var LAYERS = [{ s: 6, ds: 4, v: 20, a: 0.4 }, { s: 10, ds: 5, v: 38, a: 0.6 }, { s: 18, ds: 8, v: 55, a: 0.45 }];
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
        var d = svgEl('xmas-deer', pic('sleigh'));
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
    if (!(elm.classList.contains('poster') || elm.classList.contains('prof-tile'))) return; // pas sur les épisodes : lignes de texte
    (elm.querySelector('.poster-img') || elm.querySelector('.prof-avatar') || elm).appendChild(garland);
    elm.appendChild(bonnet);
    drawGarland();
    // relance le « pop » (lecture forcée d'une propriété pour redémarrer l'animation)
    bonnet.classList.remove('pop');
    if (level === 'full') { void bonnet.offsetWidth; bonnet.classList.add('pop'); }
  }

  /* ---------- décor : logo, accueil, flocons, clochettes, étoile ---------- */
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
    // Logos : remplacés par la version « bonnet porté » (l'image d'origine est remise hors saison)
    each('.intro-logo img, .prof-logo, .menu-logo-img', function (n) {
      if (n.getAttribute('data-orig')) return;
      n.setAttribute('data-orig', n.src);
      n.src = IPTV.xmasArt[n.classList.contains('menu-logo-img') ? 'logoMark' : 'logoFull'].src;
    });
    each('.home', function (home) {
      var box = home.querySelector('.xmas-greet');
      if (!box) {
        box = document.createElement('div'); box.className = 'xmas-greet';
        box.innerHTML = '<span class="xmas-holly">' + pic('holly') + '</span><div class="xmas-title"><span class="xmas-title-text"></span><span class="xmas-shine"></span></div>' +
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
    each('.badge-ribbon.season', function (r) { if (!r.querySelector('.xmas-bell')) r.appendChild(svgEl('xmas-bell', pic('bell'))); });
    each('.intro', function (i) {
      if (level !== 'full' || i.querySelector('.xmas-star')) return;
      i.appendChild(svgEl('xmas-star', starSvg()));
      for (var k = 1; k <= 6; k++) i.appendChild(svgEl('xmas-dust d' + k, SPARK));
    });
  }
  // Regroupe les changements (défilement rapide des rangées) : au plus un passage toutes les 120 ms
  function later() { if (!queued) { queued = true; setTimeout(decorate, 120); } }

  function undecorate() {
    each('img[data-orig]', function (n) { n.src = n.getAttribute('data-orig'); n.removeAttribute('data-orig'); });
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
    if (!item || item.kind === 'match' || item.kind === 'matchcard') return;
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
        track.appendChild(it.kind === 'match' || it.kind === 'matchcard' ? ui.matchTile(it, po) : ui.poster(it, po));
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


/* ---- ui/match.js ---- */
(function (IPTV) {
  'use strict';
  /*
   * Club de foot favori — interface : tuile « Mon club », carte « Match du jour », fiche du match, sélecteur de club.
   * Seuls transform et opacity sont animés (pastille EN DIRECT, shimmer) ; animations coupées par .anim-off (Paramètres → Noël et animations).
   */
  var el = IPTV.util.el, ui = IPTV.ui, bus = IPTV.bus, F = IPTV.football;
  function t(k, v) { return IPTV.i18n.t(k, v); }

  function logo(team, cls) {
    var box = el('div.' + cls);
    var img = el('img', { src: F.teamLogo(team, cls === 'mt-logo' ? 96 : 160), alt: '', decoding: 'async' });
    img.addEventListener('error', function () { img.style.display = 'none'; box.textContent = (team.short || team.name || '?').slice(0, 3).toUpperCase(); });
    box.appendChild(img);
    return box;
  }
  // Nom affiché : français pour les équipes nationales connues, sinon nom court ESPN
  function tname(tm) { return (IPTV.footballConfig.nationsFr || {})[tm.id] || tm.short || tm.name; }
  function liveBadge() { return el('div.m-live', {}, [el('span.m-live-dot'), el('span', { text: t('match.live') })]); }
  function scoreText(m) { return m.hs === null || m.as === null ? '' : m.hs + ' - ' + m.as; }

  // Libellé de la chaîne sous la tuile
  function chanLine(m) {
    var c = F.channel(m);
    if (c && c.channel) return '▶ ' + c.label;
    if (c && c.label) return c.label; // diffuseur connu, chaîne non trouvée dans la playlist
    return '';
  }

  function fillTile(card, item) {
    var m = item._m, now = Date.now(), ph = F.phase(m, now);
    var top = el('div.mt-top', {}, [el('span.mt-comp', { text: F.competition(m) })]);
    var mid = [logo(m.home, 'mt-logo'), null, logo(m.away, 'mt-logo')];
    var when = '';
    if (ph === 'in') { top.appendChild(liveBadge()); mid[1] = el('div.mt-score', { text: scoreText(m) || '0 - 0' }); when = m.clock && now - F.cachedAt(item._club) < 5 * F.MIN ? m.clock : ''; }
    else if (ph === 'post') { top.appendChild(el('div.m-tag', { text: t('match.finished') })); mid[1] = el('div.mt-score', { text: scoreText(m) }); when = F.when(m.t, now); }
    else if (ph === 'pp') { top.appendChild(el('div.m-tag.pp', { text: t('match.postponed') })); mid[1] = el('div.mt-vs', { text: 'VS' }); when = ''; }
    else { mid[1] = el('div.mt-vs', { text: 'VS' }); when = F.when(m.t, now); }
    card._ph = ph;
    var teams = el('div.mt-teams', {}, mid);
    var names = el('div.mt-names', {}, [el('span', { text: tname(m.home) }), el('span', { text: tname(m.away) })]);
    card.querySelector('.poster-img').textContent = '';
    card.querySelector('.poster-img').appendChild(el('div.mt-body', {}, [top, teams, names,
      el('div.mt-where', { text: t(String(m.home.id) === String(item._club) ? 'match.home' : 'match.away') }), el('div.mt-when', { text: when })]));
    card.querySelector('.poster-title').textContent = chanLine(m);
  }

  /** Tuile d'un match de la rangée « Mon club » */
  ui.matchTile = function (item) {
    var card = el('div.poster.poster-match', { 'data-focus': '', 'data-item-id': item.id }, [
      el('div.poster-img'), el('div.poster-title')
    ]);
    card._item = item;
    card._opts = {};
    if (item.skeleton) {
      card.removeAttribute('data-focus'); card.removeAttribute('data-item-id');
      card.classList.add('skel');
      return card;
    }
    if (item.kind === 'matchcard') return matchCard(card, item);
    fillTile(card, item);
    function onCh() {
      if (!card.isConnected) { bus.off('football:channels', onCh); return; }
      card.querySelector('.poster-title').textContent = chanLine(item._m);
    }
    bus.on('football:channels', onCh);
    return card;
  };

  // ---------- carte « Match du jour » ----------
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function fmtCount(ms) {
    var s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
    return pad(h) + ':' + pad(m) + ':' + pad(s % 60);
  }

  function matchCard(card, item) {
    card.classList.remove('poster-match'); card.classList.add('poster-matchcard');
    var m = item._m, now = Date.now(), ph = F.phase(m, now);
    var head = el('div.mt-top', {}, [el('span.mc-day', { text: t('match.today') }), el('span.mt-comp', { text: F.competition(m) })]);
    var mid;
    var count = el('div.mc-count');
    if (ph === 'in') { head.appendChild(liveBadge()); mid = el('div.mt-score.big', { text: scoreText(m) || '0 - 0' }); }
    else if (ph === 'post') { head.appendChild(el('div.m-tag', { text: t('match.finished') })); mid = el('div.mt-score.big', { text: scoreText(m) }); }
    else mid = el('div.mt-vs.big', { text: 'VS' });
    var teams = el('div.mt-teams.big', {}, [logo(m.home, 'mc-logo'), mid, logo(m.away, 'mc-logo')]);
    var names = el('div.mt-names.big', {}, [el('span', { text: tname(m.home) }), el('span', { text: tname(m.away) })]);
    var line = el('div.mt-when', { text: ph === 'pre' ? F.when(m.t, now) : '' });
    card.querySelector('.poster-img').appendChild(el('div.mt-body', {}, [head, teams, names, ph === 'pre' ? count : line]));
    var btn = el('div.mc-btn');
    card.replaceChild(btn, card.querySelector('.poster-title'));
    function paintBtn() {
      var c = F.channel(m);
      btn.classList.toggle('off', !(c && c.channel));
      btn.textContent = c && c.channel ? '▶ ' + t('match.watch', { ch: c.label }) : t('match.noChannel');
    }
    paintBtn();
    function onCh() { if (!card.isConnected) { bus.off('football:channels', onCh); return; } paintBtn(); }
    bus.on('football:channels', onCh);
    if (ph === 'pre') {
      var iv = setInterval(function () {
        if (!card.isConnected) { if (card._seen) clearInterval(iv); return; }
        card._seen = true;
        var left = m.t - Date.now();
        count.textContent = left > 0 ? t('match.countdown', { t: fmtCount(left) }) : t('match.kickoff');
      }, 1000);
      count.textContent = t('match.countdown', { t: fmtCount(m.t - now) });
    }
    return card;
  }

  // ---------- ouverture d'un match ----------
  function sheet(item, res) {
    var m = item._m, now = Date.now(), ph = F.phase(m, now);
    var rows = [];
    rows.push(el('div.ms-line', { text: F.competition(m) + ' · ' + t(String(m.home.id) === String(item._club) ? 'match.home' : 'match.away') }));
    rows.push(el('div.ms-line.b', { text: ph === 'pp' ? t('match.postponed') : F.when(m.t, now) }));
    if (ph === 'in') rows.push(el('div.ms-line', { text: t('match.live') + ' · ' + (scoreText(m) || '0 - 0') }));
    else if (ph === 'post') rows.push(el('div.ms-line', { text: t('match.finished') + ' · ' + scoreText(m) }));
    if (m.venue) rows.push(el('div.ms-line.dim', { text: t('match.venue', { v: m.venue }) }));
    var chLine;
    if (res && res.channel) chLine = t('match.plannedOn', { ch: res.label });
    else chLine = t('match.noChannel') + (res && res.label ? ' — ' + t('match.broadcaster', { ch: res.label }) : '');
    rows.push(el('div.ms-line.ch' + (res && res.channel ? '' : '.off'), { text: chLine }));
    var teams = el('div.ms-teams', {}, [logo(m.home, 'mc-logo'), el('div.mt-vs', { text: ph === 'pre' || ph === 'pp' ? 'VS' : scoreText(m) }), logo(m.away, 'mc-logo')]);
    var buttons = [{ label: t('match.close'), value: null }];
    if (!(res && res.channel) && ph !== 'pp') buttons.push({ label: t('match.guide', { time: F.clock(m.t) }), value: 'guide', primary: true });
    if (res && res.channel) buttons.push({ label: t('match.watch', { ch: res.label }), value: 'watch', primary: true });
    return ui.popup({ title: tname(m.home) + ' – ' + tname(m.away), body: el('div.ms-body', {}, [teams].concat(rows)), buttons: buttons }).then(function (v) {
      if (v === 'watch' && res.channel) IPTV.player.play(res.channel, { list: [res.channel] });
      else if (v === 'guide') ui.show('guide', { at: m.t });
    });
  }

  function chooser(item, res) {
    var m = item._m;
    var list = res.cands.map(function (c) { return { label: c.name, sub: res.label, image: c.logo || undefined, value: c.id }; });
    list.push({ label: t('match.guide', { time: F.clock(m.t) }), value: '__guide' });
    ui.popup({ title: t('match.pickChannel'), list: list }).then(function (v) {
      if (v === null) return;
      if (v === '__guide') { ui.show('guide', { at: m.t }); return; }
      var ch = res.cands.filter(function (c) { return c.id === v; })[0];
      if (ch) { F.rememberChannel(m, ch.id); IPTV.player.play(ch, { list: [ch] }); } // retenue pour les prochains matchs de cette compétition
    });
  }

  /**
   * Clic sur un match : en cours ou < 30 min (ou carte « Match du jour ») → chaîne directement ; sinon fiche.
   * La chaîne vient de la playlist entière (pas du filtre Enfant) mais seule cette chaîne est lancée : rien d'autre n'est débloqué.
   */
  ui.openMatch = function (item) {
    if (!item || item.skeleton || !item._m) return;
    var m = item._m, now = Date.now(), ph = F.phase(m, now);
    var res = F.channelNow(m, item._club);
    var direct = item.kind === 'matchcard' || ph === 'in' || (ph === 'pre' && m.t - now <= F.SOON);
    if (direct && res && res.channel) { IPTV.player.play(res.channel, { list: [res.channel] }); return; }
    // Plusieurs chaînes du diffuseur possibles : courte liste à choisir (ni lancement au hasard, ni écran vide)
    if (direct && res && res.cands && res.cands.length > 1) { chooser(item, res); return; }
    sheet(item, res);
  };

  // ---------- sélecteur de club ----------
  /** Résout { club: id|null } ou undefined (annulé) */
  ui.pickClub = function (cur, q, nation) {
    q = q || '';
    var found = F.search(q, nation), items = [];
    if (!q && cur) found.sort(function (a, b) { return (String(b.id) === String(cur)) - (String(a.id) === String(cur)); }); // le club actuel en premier
    var list = found.slice(0, nation ? 100 : 60);
    items.push({ label: q ? t('club.searchHint', { q: q }) : t('club.search'), value: '__search' });
    items.push({ label: t('club.none'), value: '__none' });
    list.forEach(function (c) {
      items.push({ label: c.name, sub: c.league + (String(c.id) === String(cur) ? '  ✓' : ''), image: F.logo(c.id, 96), value: c.id });
    });
    if (!list.length) items.push({ label: t('club.empty'), value: '__search' });
    return ui.popup({ title: t(nation ? 'club.labelNation' : 'club.pick'), list: items }).then(function (v) {
      if (v === null) return undefined;
      if (v === '__search') {
        return ui.keyboard(q, { title: t('club.search') }).then(function (s) { return ui.pickClub(cur, s === null ? q : String(s).trim(), nation); });
      }
      if (v === '__none') return { club: null };
      return { club: String(v) };
    });
  };

  ui.clubName = function (id) { var c = id && F.club(id); return c ? c.name : t('club.none'); };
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
        pin: existing ? existing.pin : null,
        club: existing && existing.club ? String(existing.club) : null,
        nation: existing && existing.nation ? String(existing.nation) : null
      };

      var preview = el('div.pe-preview-img');
      var previewName = el('div.pe-preview-name');
      var nameVal = el('span.pe-val');
      var pinVal = el('span.pe-val');
      var clubVal = el('span.pe-val');
      var nationVal = el('span.pe-val');
      var avatarBtns = [];

      function paint() {
        preview.innerHTML = IPTV.avatars.get(st.avatar);
        previewName.textContent = st.name;
        nameVal.textContent = st.name;
        clubVal.textContent = ui.clubName(st.club);
        nationVal.textContent = ui.clubName(st.nation);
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

      var clubRow = el('button.pe-row', { 'data-focus': '', type: 'button' }, [el('span.pe-lbl', { text: t('club.label') }), clubVal]);
      clubRow.addEventListener('click', function () {
        ui.pickClub(st.club).then(function (r) { if (r) { st.club = r.club; paint(); } IPTV.nav.focus(clubRow); });
      });

      var nationRow = el('button.pe-row', { 'data-focus': '', type: 'button' }, [el('span.pe-lbl', { text: t('club.labelNation') }), nationVal]);
      nationRow.addEventListener('click', function () {
        ui.pickClub(st.nation, '', true).then(function (r) { if (r) { st.nation = r.club; paint(); } IPTV.nav.focus(nationRow); });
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
        if (existing) IPTV.profiles.update(existing.id, { name: st.name, avatar: st.avatar, type: st.type, pin: st.pin, club: st.club, nation: st.nation });
        else {
          var np = IPTV.profiles.create({ name: st.name, avatar: st.avatar, type: st.type, pin: st.pin, club: st.club, nation: st.nation });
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
            nameRow, typeRow, el('div.pe-line', {}, [clubRow]), el('div.pe-line', {}, [nationRow]),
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

  var BUS_EVENTS = ['catalog:updated', 'watch:changed', 'newcontent:changed', 'favs:changed', 'player:closed', 'trending:updated', 'football:updated'];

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

    // Club favori : rangée « Prochains matchs » (avant les recommandations)
    ['club', 'nation'].forEach(function (k) {
      var fr = IPTV.football && IPTV.football.homeRow(k);
      if (fr) rows.push(fr);
    });

    // Jour de match : la carte « Match du jour » passe en tête des recommandations
    var recoItems = IPTV.reco.recommended(20), dayCards = IPTV.football ? IPTV.football.dayCards() : [];
    if (dayCards.length) recoItems = dayCards.concat(recoItems);
    rows.push({ key: 'reco', title: t('home.reco'), items: recoItems });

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
        return it.id + (it._sig ? '#' + it._sig : '') + (e ? '@' + e.season + '.' + e.episode + '.' + Math.round(e.pos || 0) : '');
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
        if (f._item.kind === 'match' || f._item.kind === 'matchcard') return; // pas d'affiche pour un match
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
            if (item.kind === 'match' || item.kind === 'matchcard') { ui.openMatch(item); return; }
            if (item._entry) ui.playItem(item);
            else ui.openItem(item, { list: r.favRow ? favChannels() : null });
          },
          onLongOk: function (item) {
            if (item.kind === 'match' || item.kind === 'matchcard') return;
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
        var first = rowsBox.querySelector('[data-item-id]:not(.poster-match):not(.poster-matchcard)');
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
      if (item.kind === 'match' || item.kind === 'matchcard') return true;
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

    render: function (params) {
      var now0 = (params && params.at && params.at > Date.now() - 6 * 3600000 && params.at < Date.now() + 22 * 3600000) ? params.at : Date.now(); // « guide à l'heure du match »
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

      var club = params.profileId ? IPTV.profiles.club(params.profileId) : null;
      var nation = params.profileId ? IPTV.profiles.nation(params.profileId) : null;
      var count = el('div.lk-count');
      var grid = el('div.lk-grid', { 'data-scroll-y': '' });

      function paintCount() {
        var n = Object.keys(sel).filter(function (k) { return sel[k]; }).length;
        count.textContent = n ? t('likes.count', { n: n }) : t('likes.none');
      }

      // Club de foot favori : enregistré avec les goûts
      var clubChip = el('button.lk-chip.lk-club', { 'data-focus': '', type: 'button' }, [
        el('span.lk-label')
      ]);
      function paintClub() {
        clubChip.querySelector('.lk-label').textContent = '⚽ ' + t('club.label') + ' : ' + ui.clubName(club);
        clubChip.classList.toggle('on', !!club);
      }
      clubChip.addEventListener('click', function () {
        ui.pickClub(club).then(function (r) { if (r) { club = r.club; paintClub(); } IPTV.nav.focus(clubChip); });
      });
      paintClub();
      grid.appendChild(clubChip);
      var nationChip = el('button.lk-chip.lk-club', { 'data-focus': '', type: 'button' }, [el('span.lk-label')]);
      function paintNation() {
        nationChip.querySelector('.lk-label').textContent = '🏳 ' + t('club.labelNation') + ' : ' + ui.clubName(nation);
        nationChip.classList.toggle('on', !!nation);
      }
      nationChip.addEventListener('click', function () {
        ui.pickClub(nation, '', true).then(function (r) { if (r) { nation = r.club; paintNation(); } IPTV.nav.focus(nationChip); });
      });
      paintNation();
      grid.appendChild(nationChip);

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
        IPTV.profiles.update(params.profileId, { likes: ids, club: club, nation: nation });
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

