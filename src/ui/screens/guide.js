(function (IPTV) {
  'use strict';
  var util = IPTV.util, el = util.el;
  var ui = IPTV.ui, nav = IPTV.nav, bus = IPTV.bus;
  function t(k, v) { return IPTV.i18n.t(k, v); }

  var PX = 8;            // px par minute
  var ROW_H = 84;
  var VIS = 10;          // chaînes visibles
  var VIEW_W = 1460;     // largeur de la zone programmes
  var MIN = 60000;
  var HALF = 30 * MIN;

  var active = null;

  ui.screens.guide = {
    keepAlive: false,

    render: function (params) {
      var now0 = (params && params.at && params.at > Date.now() - 6 * 3600000 && params.at < Date.now() + 22 * 3600000) ? params.at : Date.now(); // « guide à l'heure du match »
      var T0 = Math.floor((now0 - 60 * MIN) / HALF) * HALF;
      var T1 = now0 + 23 * 60 * MIN;
      var totalW = Math.ceil((T1 - T0) / MIN * PX);

      var st = {
        catId: null, channels: [], row: 0, time: now0, top: 0, scrollX: 0,
        rows: {}, selEl: null, T0: T0, T1: T1
      };
      var segCache = {};

      // ---------- DOM ----------
      var catLabel = el('span.g-cat');
      var clock = el('span.g-clock');
      var infoTitle = el('div.g-info-title');
      var infoTime = el('div.g-info-time');
      var infoDesc = el('div.g-info-desc');
      var head = el('div.g-head', {}, [
        el('div.g-head-l', {}, [el('h1.g-title', { text: t('guide.title') }), catLabel, clock]),
        el('div.g-info', {}, [infoTitle, infoTime, infoDesc])
      ]);
      var timeIn = el('div.g-time-in', { style: { width: totalW + 'px' } });
      var i, tk;
      for (tk = T0, i = 0; tk < T1; tk += HALF, i++) {
        timeIn.appendChild(el('div.g-tick', { style: { left: (i * 30 * PX) + 'px' }, text: util.fmtClock(tk) }));
      }
      var timeBox = el('div.g-time', {}, timeIn);
      var chsIn = el('div.g-chs-in');
      var chsBox = el('div.g-chs', {}, chsIn);
      var nowLine = el('div.g-now');
      var rowsIn = el('div.g-rows', { style: { width: totalW + 'px' } }, nowLine);
      var bodyBox = el('div.g-body', {}, rowsIn);
      var empty = el('div.g-empty', { text: t('guide.noChannels') });
      var root = el('div.guide', {}, [head, timeBox, chsBox, bodyBox, empty]);

      // ---------- données ----------
      function segments(ch) {
        var c = segCache[ch.id];
        if (c) return c;
        var progs = IPTV.epg.range(ch, T0, T1).slice().sort(function (a, b) { return a.start - b.start; });
        var out = [], cursor = T0;
        progs.forEach(function (p) {
          var s = Math.max(p.start, T0, cursor), e = Math.min(p.stop, T1);
          if (e <= s) return;
          if (s > cursor) out.push({ start: cursor, stop: s, none: true });
          out.push({ start: s, stop: e, prog: p });
          cursor = e;
        });
        if (cursor < T1) out.push({ start: cursor, stop: T1, none: true });
        segCache[ch.id] = out;
        return out;
      }
      function segIndexAt(segs, time) {
        for (var k = 0; k < segs.length; k++) if (segs[k].start <= time && segs[k].stop > time) return k;
        return segs.length - 1;
      }
      function px(ms) { return (ms - T0) / MIN * PX; }

      function setChannels() {
        st.channels = IPTV.catalog.items('live', st.catId || undefined);
        empty.style.display = st.channels.length ? 'none' : '';
        var cats = IPTV.catalog.categories('live'), name = t('guide.allCats');
        cats.forEach(function (c) { if (c.id === st.catId) name = c.name; });
        catLabel.textContent = name;
      }

      // ---------- rendu ----------
      function renderRows() {
        var first = Math.max(0, st.top - 2), last = Math.min(st.channels.length, st.top + VIS + 3);
        // retire le nœud « maintenant » avant de vider
        rowsIn.textContent = '';
        chsIn.textContent = '';
        st.rows = {};
        st.selEl = null;
        var now = Date.now(), r;
        for (r = first; r < last; r++) {
          var ch = st.channels[r];
          var cell = el('div.g-ch' + (IPTV.profiles.isFav(ch.id) ? '.fav' : ''), { style: { top: (r * ROW_H) + 'px' } }, [
            el('div.g-ch-logo', {}, ch.logo ? el('img', { src: ch.logo, alt: '', onerror: function () { this.style.display = 'none'; } }) : null),
            el('div.g-ch-num', { text: String(ch.num || '') }),
            el('div.g-ch-name', { text: ch.name })
          ]);
          chsIn.appendChild(cell);
          var rowEl = el('div.g-row', { style: { top: (r * ROW_H) + 'px', width: totalW + 'px' } });
          var segs = segments(ch), els = [];
          segs.forEach(function (sg) {
            var cls = 'g-blk' + (sg.none ? '.none' : '') + (sg.start <= now && sg.stop > now ? '.live' : '') + (sg.stop <= now ? '.past' : '');
            var b = el('div.' + cls.replace(/^\./, ''), { style: { left: px(sg.start) + 'px', width: Math.max(4, px(sg.stop) - px(sg.start) - 4) + 'px' } });
            if (!sg.none) {
              b.appendChild(el('div.g-blk-t', { text: sg.prog.title }));
              b.appendChild(el('div.g-blk-s', { text: util.fmtClock(sg.prog.start) + ' – ' + util.fmtClock(sg.prog.stop) }));
            } else if (segs.length === 1) {
              b.appendChild(el('div.g-blk-t', { text: t('player.noEpg') }));
            }
            rowEl.appendChild(b);
            els.push(b);
          });
          rowsIn.appendChild(rowEl);
          st.rows[r] = { segs: segs, els: els };
        }
        rowsIn.appendChild(nowLine);
        nowLine.style.height = (st.channels.length * ROW_H) + 'px';
        placeNow();
        applyTransform();
        select();
      }

      function applyTransform() {
        var y = -st.top * ROW_H;
        rowsIn.style.transform = 'translate(' + (-st.scrollX) + 'px,' + y + 'px)';
        timeIn.style.transform = 'translateX(' + (-st.scrollX) + 'px)';
        chsIn.style.transform = 'translateY(' + y + 'px)';
      }

      function placeNow() {
        nowLine.style.left = px(Date.now()) + 'px';
        clock.textContent = util.fmtClock(Date.now());
      }

      function select() {
        var rd = st.rows[st.row];
        if (st.selEl) st.selEl.classList.remove('sel');
        st.selEl = null;
        if (!rd) return;
        var k = segIndexAt(rd.segs, st.time);
        st.selEl = rd.els[k];
        if (st.selEl) st.selEl.classList.add('sel');
        var sg = rd.segs[k];
        if (sg) {
          var ch = st.channels[st.row];
          if (sg.none) { infoTitle.textContent = ch.name; infoTime.textContent = t('player.noEpg'); infoDesc.textContent = ''; }
          else {
            infoTitle.textContent = sg.prog.title;
            infoTime.textContent = ch.name + '  ·  ' + util.fmtClock(sg.prog.start) + ' – ' + util.fmtClock(sg.prog.stop);
            infoDesc.textContent = sg.prog.desc || '';
          }
        }
      }

      function ensureVisible(sg) {
        var x0 = px(sg.start), x1 = px(sg.stop);
        if (x1 - x0 > VIEW_W) { st.scrollX = x0; }
        else if (x0 < st.scrollX) st.scrollX = x0;
        else if (x1 > st.scrollX + VIEW_W) st.scrollX = x1 - VIEW_W;
        st.scrollX = Math.max(0, Math.min(totalW - VIEW_W, st.scrollX));
      }

      function moveRow(delta) {
        if (!st.channels.length) return;
        var r = Math.max(0, Math.min(st.channels.length - 1, st.row + delta));
        if (r === st.row) return;
        st.row = r;
        var top = st.top;
        if (r < top) top = r; else if (r > top + VIS - 1) top = r - VIS + 1;
        top = Math.max(0, Math.min(Math.max(0, st.channels.length - VIS), top));
        if (top !== st.top || !st.rows[r]) { st.top = top; renderRows(); } else select();
      }

      function moveCol(delta) {
        var rd = st.rows[st.row];
        if (!rd) return;
        var k = segIndexAt(rd.segs, st.time) + delta;
        if (k < 0 || k >= rd.segs.length) return;
        var sg = rd.segs[k];
        st.time = sg.start;
        ensureVisible(sg);
        applyTransform();
        select();
      }

      function chooseCategory() {
        var cats = IPTV.catalog.categories('live');
        var list = [{ label: t('guide.allCats'), value: '__all' }];
        cats.forEach(function (c) { list.push({ label: c.name, value: c.id }); });
        ui.popup({ title: t('guide.filter'), list: list }).then(function (v) {
          if (v === null || v === undefined || !root.isConnected) return;
          st.catId = v === '__all' ? null : v;
          st.row = 0; st.top = 0;
          setChannels();
          renderRows();
        });
      }

      function activate() {
        var rd = st.rows[st.row];
        if (!rd) return;
        var ch = st.channels[st.row];
        var sg = rd.segs[segIndexAt(rd.segs, st.time)];
        var now = Date.now();
        if (!sg || sg.none || (sg.start <= now && sg.stop > now)) {
          IPTV.player.play(ch, { list: st.channels });
          return;
        }
        var p = sg.prog;
        ui.popup({
          title: p.title,
          body: ch.name + '  ·  ' + util.fmtClock(p.start) + ' – ' + util.fmtClock(p.stop) + (p.desc ? '\n\n' + p.desc : ''),
          buttons: [{ label: t('btn.watchChannel'), value: 'watch', primary: true }, { label: t('btn.close'), value: null }]
        }).then(function (v) { if (v === 'watch') IPTV.player.play(ch, { list: st.channels }); });
      }

      root._key = function (code) {
        var K = nav.KEYS;
        switch (code) {
          // Haut sur la première chaîne : choix de la catégorie (télécommandes sans touche JAUNE)
          case K.UP: if (st.row === 0) chooseCategory(); else moveRow(-1); return true;
          case K.DOWN: moveRow(1); return true;
          case K.LEFT: moveCol(-1); return true;
          case K.RIGHT: moveCol(1); return true;
          case K.CH_UP: moveRow(-VIS); return true;
          case K.CH_DOWN: moveRow(VIS); return true;
          case K.ENTER: activate(); return true;
          case K.YELLOW: chooseCategory(); return true;
          case K.RED:
            if (st.channels[st.row]) { ui.toggleFav(st.channels[st.row]); renderRows(); }
            return true;
          default: return false;
        }
      };

      // ---------- init ----------
      setChannels();
      var last = IPTV.catalog.byId(IPTV.watch.lastChannel());
      for (i = 0; i < st.channels.length; i++) if (st.channels[i] === last) { st.row = i; break; }
      st.top = Math.max(0, Math.min(Math.max(0, st.channels.length - VIS), st.row - 2));
      st.scrollX = Math.max(0, px(now0 - 30 * MIN));
      renderRows();

      var timer = null;
      root._on = function () {
        timer = setInterval(placeNow, 30000);
        root._epg = function () { if (!root.isConnected) return; segCache = {}; renderRows(); };
        bus.on('epg:updated', root._epg);
      };
      root._off = function () {
        clearInterval(timer);
        bus.off('epg:updated', root._epg);
      };
      return root;
    },

    onShow: function (root) {
      active = root;
      root._on();
      ui.colorHints([{ color: 'yellow', label: t('hint.filter') }, { color: 'red', label: t('hint.fav') }]);
    },

    onHide: function () {
      if (active && active._off) active._off();
      active = null;
    },

    onKey: function (code) {
      return active && active._key ? active._key(code) : false;
    },

    onBack: function () {
      if (!ui.back()) ui.show('home', {}, { replace: true });
      return true;
    }
  };
})(window.IPTV);
