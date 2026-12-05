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
