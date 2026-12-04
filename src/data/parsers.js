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
