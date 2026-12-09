(function (IPTV) {
  'use strict';
  var el = IPTV.util.el;
  var ui = IPTV.ui;
  function t(k, v) { return IPTV.i18n.t(k, v); }

  // =====================================================================
  // Première configuration
  // =====================================================================
  function askPin() {
    return ui.pinPrompt(t('pin.create')).then(function (a) {
      if (a === null) return null;
      return ui.pinPrompt(t('pin.confirm')).then(function (b) {
        if (b === null) return null;
        if (a !== b) { ui.toast(t('pin.mismatch')); return askPin(); }
        return a;
      });
    });
  }

  ui.screens.setup = {
    render: function () {
      var go = ui.button(t('setup.start'), { class: 'btn primary setup-go', 'data-autofocus': '' }, function () {
        var step = IPTV.profiles.parentPin.isSet() ? Promise.resolve('keep') : askPin();
        step.then(function (pin) {
          if (pin === null) return;
          if (pin !== 'keep') IPTV.profiles.parentPin.set(pin);
          ui.show('sourceEdit', { onDone: function () { IPTV.app.afterSetup(); } });
        });
      });
      // Logo publié avec l'appli (docs/logo.png) ; sans réseau : le nom en texte
      var sub = el('div.setup-sub', { text: t('app.name') });
      var logo = el('img.setup-logo', { src: IPTV.app.remoteBase() + 'logo.png', alt: '' });
      logo.addEventListener('load', function () { sub.style.display = 'none'; });
      logo.addEventListener('error', function () { logo.style.display = 'none'; });
      return el('div.setup-screen', {}, [
        el('div.setup-card', {}, [
          logo,
          el('h1.setup-title', { text: t('setup.welcome') }),
          sub,
          el('p.setup-text', { text: t('setup.intro') }),
          el('p.setup-text.dim', { text: t('setup.pinInfo') }),
          go
        ])
      ]);
    },
    onBack: function () { return true; }
  };

  // =====================================================================
  // Ajout / modification d'une playlist
  // =====================================================================
  ui.screens.sourceEdit = {
    render: function (params) {
      params = params || {};
      var srcs = IPTV.catalog.sources();
      var existing = null, i;
      if (params.id) for (i = 0; i < srcs.length; i++) if (srcs[i].id === params.id) existing = srcs[i];
      var st = existing ? {
        name: existing.name || '', type: existing.type || 'm3u', url: existing.url || '', server: existing.server || '',
        username: existing.username || '', password: existing.password || '', epgUrl: existing.epgUrl || ''
      } : { name: t('source.nameDefault'), type: 'm3u', url: '', server: '', username: '', password: '', epgUrl: '' };
      var savedId = existing ? existing.id : null;

      var fields = {};
      var fieldDefs = [
        { key: 'name', label: 'source.name', types: ['m3u', 'xtream'] },
        { key: 'url', label: 'source.url', types: ['m3u'] },
        { key: 'server', label: 'source.server', types: ['xtream'] },
        { key: 'username', label: 'source.user', types: ['xtream'] },
        { key: 'password', label: 'source.pass', types: ['xtream'], secret: true },
        { key: 'epgUrl', label: 'source.epg', types: ['m3u', 'xtream'] }
      ];
      var form = el('div.se-form');
      var m3uBtn, xtBtn;

      function show(def) {
        var v = st[def.key] || '';
        if (def.secret && v) return new Array(v.length + 1).join('•');
        return v || '—';
      }
      function paint() {
        m3uBtn.classList.toggle('on', st.type === 'm3u');
        xtBtn.classList.toggle('on', st.type === 'xtream');
        fieldDefs.forEach(function (d) {
          var f = fields[d.key];
          f.row.style.display = d.types.indexOf(st.type) >= 0 ? '' : 'none';
          f.val.textContent = show(d);
        });
      }

      m3uBtn = ui.button(t('source.m3u'), { class: 'btn se-toggle' }, function () { st.type = 'm3u'; paint(); });
      xtBtn = ui.button(t('source.xtream'), { class: 'btn se-toggle' }, function () { st.type = 'xtream'; paint(); });
      var typeRow = el('div.se-line', {}, [el('span.pe-lbl', { text: t('source.type') }), m3uBtn, xtBtn]);

      fieldDefs.forEach(function (d) {
        var val = el('span.pe-val');
        var row = el('button.pe-row', { 'data-focus': '', type: 'button' }, [el('span.pe-lbl', { text: t(d.label) }), val]);
        row.addEventListener('click', function () {
          ui.keyboard(st[d.key] || '', { title: t(d.label), secret: !!d.secret }).then(function (v) {
            if (v !== null) { st[d.key] = d.key === 'password' ? v : v.trim(); paint(); }
          });
        });
        fields[d.key] = { row: row, val: val };
      });

      form.appendChild(fields.name.row);
      form.appendChild(typeRow);
      ['url', 'server', 'username', 'password', 'epgUrl'].forEach(function (k) { form.appendChild(fields[k].row); });

      function done() {
        if (params.onDone) params.onDone(); else if (!ui.back()) IPTV.app.showProfiles();
      }

      function save() {
        var ok = st.name && (st.type === 'm3u' ? st.url : (st.server && st.username && st.password));
        if (!ok) { ui.toast(t('source.missing')); return; }
        var src = { id: savedId || IPTV.util.uid(), name: st.name, type: st.type, epgUrl: st.epgUrl || '', enabled: existing ? existing.enabled !== false : true };
        if (st.type === 'm3u') src.url = st.url;
        else { src.server = st.server; src.username = st.username; src.password = st.password; }
        var list = IPTV.catalog.sources().filter(function (s) { return s.id !== src.id; });
        list.push(src);
        // conserve l'ordre si modification
        if (existing) list = IPTV.catalog.sources().map(function (s) { return s.id === src.id ? src : s; });
        IPTV.catalog.saveSources(list);
        // Nouvelle playlist : c'est elle qu'on veut voir (les autres restent enregistrées)
        var prevActive = IPTV.catalog.activeId();
        if (!existing) IPTV.catalog.setActive(src.id);
        savedId = src.id;
        var ld = ui.loading(t('source.loading'));
        IPTV.catalog.load({ force: true }).then(function () {
          ld.close();
          try { IPTV.epg.load({ force: true }); } catch (e) { /* EPG facultatif */ }
          done();
        }, function (e) {
          ld.close();
          ui.popup({
            title: t('error.generic'),
            body: t('source.error', { msg: (e && e.message) || String(e) }),
            buttons: [{ label: t('btn.fix'), value: 'fix', primary: true }, { label: t('btn.ignore'), value: 'ignore' }]
          }).then(function (v) {
            if (v !== 'ignore') return;
            // Playlist injoignable gardée en réserve : on reste sur celle d'avant
            if (!existing && prevActive && prevActive !== src.id) IPTV.catalog.setActive(prevActive);
            done();
          });
        });
      }

      var demo = ui.button(t('setup.demo'), { class: 'btn' }, function () {
        st.type = 'm3u'; st.name = 'Démo'; st.url = IPTV.app.demoUrl(); st.epgUrl = ''; paint(); save(); // ajoute et charge directement (avant : il fallait deviner d'appuyer sur Enregistrer)
      });
      var buttons = el('div.se-buttons', {}, [
        ui.button(t('source.save'), { class: 'btn primary' }, save),
        demo,
        ui.button(t('btn.cancel'), { class: 'btn' }, function () { if (!ui.back()) done(); })
      ]);

      var root = el('div.se-screen', {}, [
        el('h1.pe-title', { text: t(existing ? 'source.edit' : 'setup.addSource') }),
        form, buttons
      ]);
      paint();
      return root;
    },
    onBack: function () {
      if (!ui.back()) return true;
      return true;
    }
  };
})(window.IPTV);
