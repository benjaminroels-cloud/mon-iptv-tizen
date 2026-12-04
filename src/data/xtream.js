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
