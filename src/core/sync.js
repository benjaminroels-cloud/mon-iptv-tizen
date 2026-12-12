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
