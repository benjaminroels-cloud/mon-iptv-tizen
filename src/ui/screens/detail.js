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
