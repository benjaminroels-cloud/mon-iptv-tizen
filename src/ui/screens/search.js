(function (IPTV) {
  'use strict';
  var util = IPTV.util, el = util.el;
  var ui = IPTV.ui, nav = IPTV.nav;
  function t(k, v) { return IPTV.i18n.t(k, v); }

  var KEYS = 'abcdefghijklmnopqrstuvwxyz0123456789\''.split('');
  var active = null;

  ui.screens.search = {
    render: function () {
      var q = '';
      var field = el('div.sr-field');
      var keys = el('div.sr-keys');
      var results = el('div.sr-results', { 'data-scroll-y': '' });
      var msg = el('div.sr-msg', { text: t('search.hint') });
      var root = el('div.search', {}, [
        el('div.sr-left', {}, [el('h1.sr-title', { text: t('search.title') }), field, keys]),
        el('div.sr-right', {}, [msg, results]),
        ui.menu(null, 'search')
      ]);

      function paint() {
        field.textContent = '';
        if (q) field.appendChild(document.createTextNode(q)); else field.appendChild(el('span.sr-ph', { text: t('search.placeholder') }));
        field.appendChild(el('span.kb-caret'));
      }

      function playOrInfo(ch, prog, list) {
        var now = Date.now();
        if (prog.start <= now && prog.stop > now) { IPTV.player.play(ch, { list: list }); return; }
        ui.popup({
          title: prog.title,
          body: ch.name + '  ·  ' + util.fmtClock(prog.start) + ' – ' + util.fmtClock(prog.stop) + (prog.desc ? '\n\n' + prog.desc : ''),
          buttons: [{ label: t('btn.watchChannel'), value: 'w', primary: true }, { label: t('btn.close'), value: null }]
        }).then(function (v) { if (v === 'w') IPTV.player.play(ch, { list: list }); });
      }

      function run() {
        if (!root.isConnected) return;
        results.textContent = '';
        if (q.length < 2) { msg.textContent = t('search.hint'); msg.style.display = ''; return; }
        var res = IPTV.catalog.search(q);
        var kid = IPTV.kids.active();
        var any = false;
        function add(key, items, extra) {
          if (!items.length) return;
          any = true;
          var o = { size: extra && extra.size ? extra.size : (kid ? 'kid' : 'poster'), seriesStatus: ui.seriesStatus };
          o.onSelect = extra && extra.onSelect ? extra.onSelect : function (it) { ui.openItem(it, { list: res.live }); };
          o.onLongOk = function (it) { if (!it._prog) ui.itemMenu(it, { list: res.live }).then(function () { ui.refreshBadges(root); }); };
          results.appendChild(ui.row(t(key) + ' (' + items.length + ')', items, o));
        }
        add('search.channels', res.live, { size: 'channel' });
        add('search.movies', res.movies);
        add('search.series', res.series);
        var progs = res.programs.map(function (x) {
          return Object.assign({}, x.channel, {
            id: 'prog:' + x.channel.id + ':' + x.prog.start,
            name: util.fmtClock(x.prog.start) + ' ' + x.prog.title,
            _prog: x.prog, _ch: x.channel
          });
        });
        add('search.programs', progs, {
          size: 'channel',
          onSelect: function (it) { playOrInfo(it._ch, it._prog, res.live); }
        });
        msg.textContent = t('search.none');
        msg.style.display = any ? 'none' : '';
      }
      var schedule = util.debounce(run, 300);

      function setQ(v) { q = v; paint(); schedule(); }
      function addCh(c) { setQ(q + c); }
      function del() { setQ(q.slice(0, -1)); }

      KEYS.forEach(function (k) {
        var b = ui.button(k, { class: 'btn sr-key' }, function () { addCh(k); });
        if (k === 'a') b.setAttribute('data-autofocus', '');
        keys.appendChild(b);
      });
      keys.appendChild(ui.button(t('kb.space'), { class: 'btn sr-key sr-wide' }, function () { if (q && q[q.length - 1] !== ' ') addCh(' '); }));
      keys.appendChild(ui.button(t('kb.delete'), { class: 'btn sr-key sr-wide' }, del));
      keys.appendChild(ui.button('✕', { class: 'btn sr-key sr-wide' }, function () { setQ(''); }));

      root._add = addCh; root._del = del; root._run = run;
      paint();
      return root;
    },

    onShow: function (root) {
      active = root;
      ui.colorHints(null);
    },
    onHide: function () { active = null; },

    onKey: function (code, e) {
      if (!active) return false;
      var f = nav.current();
      var inKeys = f && active.contains(f) && !f.closest('.sr-results') && !f.closest('.menu');
      if (!inKeys && f && f.closest('.sr-results')) {
        // Dans les résultats : on ne capture que la saisie physique
        if (!(e && e.key && e.key.length === 1 && /[a-z0-9]/i.test(e.key))) return false;
      }
      if (e && e.keyCode === 8) { active._del(); return true; }
      if (e && e.key && e.key.length === 1 && /[a-z0-9' ]/i.test(e.key) && !e.ctrlKey) {
        if (code >= 48 && code <= 57 || /[a-z' ]/i.test(e.key)) { active._add(e.key.toLowerCase()); return true; }
      }
      if (code >= 48 && code <= 57 && !(f && f.closest('.menu'))) { active._add(String.fromCharCode(code)); return true; }
      return false;
    },

    onBack: function () {
      var f = nav.current(), cur = ui.current();
      if (!f || !cur) return false;
      var root = cur.el;
      if (f.closest('.menu')) return false;
      if (f.closest('.sr-results')) {
        var k = root.querySelector('.sr-key');
        if (k) { nav.focus(k); return true; }
      }
      var m = root.querySelector('.menu-item.active');
      if (m) { nav.focus(m); return true; }
      return false;
    }
  };
})(window.IPTV);
