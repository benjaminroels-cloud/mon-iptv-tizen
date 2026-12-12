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
