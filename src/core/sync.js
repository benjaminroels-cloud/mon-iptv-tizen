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
        favs: fy > fx ? (y.favs || []) : (x.favs || []),
        favKeys: Object.assign({}, obj(x.favKeys), obj(y.favKeys)), // œuvre de chaque favori (lien entre playlists)
        favsAt: Math.max(fx, fy)
      };
    });
    return out;
  }

  // ---------- données locales <-> document ----------
  function pkey(id, name) { return 'p.' + id + '.' + name; }

  function localDoc() {
    var doc = { v: DOC_V, deleted: obj(store.get('sync.deleted', {})), profiles: {} };
    (store.get('profiles', []) || []).forEach(function (p) {
      var meta = {};
      META_KEYS.forEach(function (k) { if (p[k] !== undefined) meta[k] = p[k]; });
      doc.profiles[p.id] = {
        meta: meta,
        watch: obj(store.get(pkey(p.id, 'watch'), {})),
        favs: store.get(pkey(p.id, 'favs'), []) || [],
        favKeys: obj(store.get(pkey(p.id, 'favKeys'), {})),
        favsAt: ts(store.get(pkey(p.id, 'favsAt'), 0))
      };
    });
    return doc;
  }

  // Écrit chez soi ce qui diffère ; renvoie true si quelque chose a changé
  function applyDoc(doc) {
    var changed = { profiles: false, watch: false, favs: false };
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
      if (ts(r.favsAt) > ts(store.get(pkey(id, 'favsAt'), 0))) {
        store.set(pkey(id, 'favs'), r.favs || []);
        store.set(pkey(id, 'favsAt'), ts(r.favsAt));
        changed.favs = true;
      }
      var fk = obj(r.favKeys);
      if (JSON.stringify(fk) !== JSON.stringify(obj(store.get(pkey(id, 'favKeys'), {})))) store.set(pkey(id, 'favKeys'), fk);
    });
    if (changed.profiles) store.set('profiles', list);
    return changed;
  }

  // ---------- transport ----------
  function isHub() { return !!(window.AndroidApp && AndroidApp.syncGet); }
  function hubIp() { return store.get('sync.hub', ''); }

  function http(method, url, body) {
    return new Promise(function (resolve, reject) {
      var x = new XMLHttpRequest();
      x.open(method, url, true);
      x.timeout = 15000;
      if (body !== undefined) x.setRequestHeader('Content-Type', 'text/plain;charset=UTF-8');
      x.onload = function () { resolve({ status: x.status, text: x.responseText }); };
      x.onerror = function () { reject(new Error('réseau')); };
      x.ontimeout = function () { reject(new Error('délai')); };
      x.send(body);
    });
  }

  // { rev, doc } du relais
  function hubGet() {
    if (isHub()) return Promise.resolve(JSON.parse(AndroidApp.syncGet()));
    return http('GET', 'http://' + hubIp() + ':' + PORT + '/sync').then(function (r) {
      if (r.status !== 200) throw new Error('HTTP ' + r.status);
      return JSON.parse(r.text);
    });
  }
  // true si écrit, false si la révision a changé entre-temps (conflit : recommencer)
  function hubPut(rev, doc) {
    var s = JSON.stringify(doc);
    if (isHub()) return Promise.resolve(AndroidApp.syncPut(rev, s) >= 0);
    return http('POST', 'http://' + hubIp() + ':' + PORT + '/sync?rev=' + rev, s).then(function (r) {
      if (r.status === 409) return false;
      if (r.status !== 200) throw new Error('HTTP ' + r.status);
      return true;
    });
  }

  var sync = { PORT: PORT, mergeDocs: mergeDocs, localDoc: localDoc, applyDoc: applyDoc, isHub: isHub };
  var running = null, lastOk = 0, lastErr = '';

  sync.enabled = function () { return isHub() ? store.get('sync.on', false) === true : !!hubIp() && store.get('sync.on', false) === true; };
  sync.status = function () { return { ok: lastOk, err: lastErr }; };

  sync.now = function () {
    if (!sync.enabled()) return Promise.resolve(false);
    if (running) return running;
    var tries = 0;
    function once() {
      return hubGet().then(function (h) {
        var merged = mergeDocs(h && h.doc, localDoc());
        var ch = applyDoc(merged);
        return hubPut(h ? h.rev : 0, merged).then(function (ok) {
          if (!ok && ++tries < 3) return once();
          if (ch.profiles) bus.emit('profiles:changed');
          if (ch.watch) bus.emit('watch:changed', null);
          if (ch.favs) bus.emit('favs:changed', null);
          return ok;
        });
      });
    }
    running = once().then(function (ok) {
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
