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
