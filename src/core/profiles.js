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
  // Un favori peut être mémorisé sous un autre id du même élément (version d'une chaîne regroupée ↔ groupe)
  function sameItem(favId, itemId) {
    if (favId === itemId) return true;
    var C = IPTV.catalog, it = C && C.byId(itemId);
    return !!it && C.byId(favId) === it;
  }
  profiles.isFav = function (itemId) { return profiles.favs().some(function (f) { return sameItem(f, itemId); }); };
  profiles.toggleFav = function (itemId) {
    var f = profiles.favs(), had = f.some(function (x) { return sameItem(x, itemId); });
    if (had) f = f.filter(function (x) { return !sameItem(x, itemId); }); else f.unshift(itemId);
    profiles.setData('favs', f);
    profiles.setData('favsAt', Date.now());
    IPTV.bus.emit('favs:changed', itemId);
    return !had;
  };

  IPTV.profiles = profiles;
})(window.IPTV);
