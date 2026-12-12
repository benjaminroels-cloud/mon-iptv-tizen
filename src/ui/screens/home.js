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
