(function (IPTV) {
  'use strict';
  var util = IPTV.util, el = util.el;
  var ui = IPTV.ui, nav = IPTV.nav, bus = IPTV.bus;
  function t(k, v) { return IPTV.i18n.t(k, v); }

  var SECTIONS = [
    { id: 'version', label: 'settings.update' },
    { id: 'sources', label: 'settings.sources' },
    { id: 'tmdb', label: 'settings.tmdb' },
    { id: 'categories', label: 'settings.categories' },
    { id: 'likes', label: 'likes.title' },
    { id: 'live', label: 'settings.liveChannels' },
    { id: 'kids', label: 'settings.kids' },
    { id: 'pin', label: 'settings.pin' },
    { id: 'refresh', label: 'settings.refresh' },
    { id: 'backup', label: 'settings.backup' },
    { id: 'sync', label: 'sync.title' },
    { id: 'season', label: 'xmas.section' },
    { id: 'profile', label: 'settings.switchProfile' }
  ];
  var KIND_LABEL = { live: 'settings.live', movie: 'settings.movies', series: 'settings.series' };
  var active = null;

  function hostOf(u) {
    try { return new URL(u).host; } catch (e) { return String(u || '').replace(/^https?:\/\//, '').split(/[\/?]/)[0]; }
  }
  function errMsg(e) { return (e && e.message) || String(e); }

  ui.screens.settings = {
    keepAlive: true,

    render: function () {
      var st = { sec: 'version', kind: 'live', kidSel: null, multi: false, checked: {} };
      // Colonne : depuis le panneau, haut/bas restent dans le panneau ; on revient aux rubriques par Gauche
      // 11 rubriques dépassent la hauteur de l'écran : la colonne défile avec le focus
      var secBox = el('div.st-secs', { 'data-nav-column': '', 'data-scroll-y': '' });
      var panel = el('div.st-panel', { 'data-scroll-y': '' });
      var root = el('div.settings', {}, [
        el('h1.st-title', { text: t('settings.title') }),
        el('div.st-body', {}, [secBox, panel])
      ]);
      var secBtns = {};

      // ---------- utilitaires ----------
      function panelFocusables() { return Array.prototype.slice.call(panel.querySelectorAll('[data-focus]')); }

      function rerender(focusKey) {
        var f = nav.current();
        var idx = f && panel.contains(f) ? panelFocusables().indexOf(f) : -1;
        var keep = f && panel.contains(f) ? f.getAttribute('data-key') : null;
        var sc = panel.scrollTop;
        renderSection();
        panel.scrollTop = sc;
        if (idx < 0 && !focusKey) return;
        var list = panelFocusables(), target = null, k = focusKey || keep;
        if (k) list.forEach(function (b) { if (b.getAttribute('data-key') === k) target = b; });
        if (!target) target = list[Math.min(idx < 0 ? 0 : idx, list.length - 1)];
        if (target) nav.focus(target);
      }

      function btn(label, cls, fn, key) {
        var b = ui.button(label, { class: 'btn ' + (cls || ''), 'data-key': key || null }, fn);
        return b;
      }
      function head(text) { return el('h2.st-h', { text: text }); }
      function note(text) { return el('p.st-note', { text: text }); }
      // Mode d'emploi pas à pas affiché en bas d'une rubrique
      function tuto(titleKey, keys) {
        panel.appendChild(head(t(titleKey)));
        // Chaque étape est focalisable : la télécommande descend étape par étape et le panneau défile avec le focus
        keys.forEach(function (k, i) {
          panel.appendChild(el('p.st-note.st-step', { 'data-focus': '', text: (i + 1) + '. ' + t(k) }));
        });
      }

      function reloadCatalog() {
        var ld = ui.loading(t('source.loading'));
        return IPTV.catalog.load({ force: true }).then(function () { ld.close(); }, function (e) {
          ld.close();
          ui.toast(t('source.error', { msg: errMsg(e) }), 6000);
        });
      }

      // ---------- sections ----------
      var R = {};

      R.version = function () {
        panel.appendChild(head(t('app.name')));
        panel.appendChild(el('p.st-big', { text: t('settings.version', { version: IPTV.VERSION || '' }) }));
        var b = btn(t('update.check'), 'primary', function () {
          if (!window.SHELL || !SHELL.checkUpdate) { ui.toast(t('update.none', { version: IPTV.VERSION || '' })); return; }
          b.textContent = t('settings.updating');
          SHELL.checkUpdate().then(function (r) {
            b.textContent = t('update.check');
            if (r && r.updated) ui.toast(t('update.found', { version: r.version }), 5000);
            else ui.toast(t('update.none', { version: (r && r.version) || IPTV.VERSION || '' }));
          }, function (e) { b.textContent = t('update.check'); ui.toast(t('error.network') + ' (' + errMsg(e) + ')'); });
        });
        panel.appendChild(b);
        // Diagnostic de fluidité (maison seulement, absent de la version publique)
        if (!IPTV.license.required()) {
        panel.appendChild(head(t('perf.title')));
        panel.appendChild(note(t('perf.note')));
        var pb = btn(t(nav.perf() ? 'perf.on' : 'perf.off'), nav.perf() ? 'on' : '', function () {
          var on = nav.perf(!nav.perf());
          pb.textContent = t(on ? 'perf.on' : 'perf.off');
          pb.classList.toggle('on', on);
        });
        panel.appendChild(pb);
        }
        // Version publique : état de la licence, achat possible pendant l'essai
        var L = IPTV.license;
        if (L.required()) {
          panel.appendChild(head(t('lic.section')));
          panel.appendChild(note(L.paid() ? t('lic.active') : t('lic.trialLeft', { n: L.trialLeft() })));
          if (L.paid() && L.recoveryKey()) panel.appendChild(note(t('lic.rkShow', { key: L.recoveryKey() })));
          if (!L.paid()) panel.appendChild(btn(t('lic.buy'), 'primary', function () { ui.show('license', { canSkip: true }); }));
        }
        // Canal Test (maison seulement, absent de la version publique) : charge docs/beta/ au lieu de la version publiée (voir app.betaWanted)
        if (!L.required()) {
        var beta = IPTV.app.betaWanted();
        panel.appendChild(head(t('beta.title')));
        panel.appendChild(note(t(IPTV.BETA ? 'beta.running' : 'beta.note')));
        panel.appendChild(btn(t(beta ? 'beta.on' : 'beta.off'), beta ? 'on' : '', function () {
          IPTV.app.setBeta(!beta);
          ui.toast(t('beta.restart'), 3000);
          setTimeout(function () { location.reload(); }, 1500);
        }));
        }
      };

      R.sources = function () {
        panel.appendChild(head(t('settings.sources')));
        var list = IPTV.catalog.sources();
        if (!list.length) panel.appendChild(note(t('source.empty')));
        if (list.length > 1) panel.appendChild(note(t('source.oneAtATime')));
        var activeId = IPTV.catalog.activeId();
        list.forEach(function (s) {
          var on = s.id === activeId;
          var desc = (s.type === 'xtream' ? t('source.xtream') + ' · ' + hostOf(s.server) + ' · ' + (s.username || '') + ' · •••' : t('source.m3u') + ' · ' + hostOf(s.url));
          var line = el('div.st-src' + (on ? '' : '.off'), {}, [
            el('div.st-src-info', {}, [el('div.st-src-name', { text: s.name }), el('div.st-src-desc', { text: desc })]),
            el('div.st-src-btns', {}, [
              // Une seule playlist utilisée : « Utiliser » bascule dessus
              btn(t(on ? 'source.inUse' : 'source.use'), on ? 'on' : '', function () {
                if (on) return;
                ui.switchSource(s.id).then(function () { if (panel.isConnected) rerender('tg' + s.id); });
              }, 'tg' + s.id),
              btn(t('btn.edit'), '', function () {
                ui.show('sourceEdit', { id: s.id, onDone: function () { ui.back(); } });
              }, 'ed' + s.id),
              btn(t('btn.delete'), 'danger', function () {
                ui.popup({
                  title: t('btn.delete'), body: t('source.deleteConfirm', { name: s.name }),
                  buttons: [{ label: t('btn.cancel'), value: false }, { label: t('btn.delete'), value: true }]
                }).then(function (ok) {
                  if (!ok) return;
                  IPTV.catalog.saveSources(IPTV.catalog.sources().filter(function (x) { return x.id !== s.id; }));
                  rerender();
                  reloadCatalog();
                });
              }, 'rm' + s.id)
            ])
          ]);
          panel.appendChild(line);
        });
        panel.appendChild(btn(t('source.add'), 'primary', function () {
          ui.show('sourceEdit', { onDone: function () { ui.back(); } });
        }, 'add'));
      };

      R.tmdb = function () {
        panel.appendChild(head(t('settings.tmdb')));
        panel.appendChild(note(t('settings.tmdbHint')));
        var s = IPTV.store.get('settings') || {};
        var key = String(s.tmdbKey || '');
        panel.appendChild(el('p.st-big', { text: key ? t('settings.tmdbSet') + ' ••••' + key.slice(-4) : t('settings.tmdbNone') }));
        panel.appendChild(btn(t('settings.tmdbKey'), 'primary', function () {
          ui.keyboard(key, { title: t('settings.tmdbKey') }).then(function (v) {
            if (v === null || v === undefined || !String(v).trim()) return;
            var s2 = IPTV.store.get('settings') || {};
            s2.tmdbKey = String(v).trim();
            IPTV.store.set('settings', s2);
            if (IPTV.artwork && IPTV.artwork.forgetFailures) IPTV.artwork.forgetFailures();
            ui.toast(t('settings.tmdbSaved'));
            rerender('tmdbkey');
          });
        }, 'tmdbkey'));
        if (key) {
          panel.appendChild(btn(t('settings.tmdbRemove'), 'danger', function () {
            var s3 = IPTV.store.get('settings') || {};
            delete s3.tmdbKey;
            IPTV.store.set('settings', s3);
            rerender('tmdbkey');
          }, 'tmdbrm'));
        }
        // QR code vers la page guidée (fichier fixe publié avec le site ; absent hors ligne ou sur la version de la maison : masqué)
        var qrImg = el('img.tmdb-qr', { src: IPTV.app.remoteBase() + 'tmdb-qr.svg?v=' + encodeURIComponent(IPTV.VERSION || ''), alt: '' });
        var qrBox = el('div.st-step.tmdb-qrbox', { 'data-focus': '' }, [qrImg, el('div.st-note', { text: t('tmdb.qrNote') })]);
        qrImg.addEventListener('error', function () { qrBox.style.display = 'none'; });
        panel.appendChild(qrBox);
        panel.appendChild(note(t('tmdb.attribution')));
        tuto('tmdb.tutoTitle', ['tmdb.t1', 'tmdb.t2', 'tmdb.t3', 'tmdb.t4']);
      };

      function catAction(kind, c) {
        var hidden = ui.catHidden(kind).indexOf(c.id) >= 0;
        ui.popup({
          title: c.name,
          list: [
            { label: t(hidden ? 'settings.show' : 'settings.hide'), value: 'h' },
            { label: t('settings.moveUp'), value: 'u' },
            { label: t('settings.moveDown'), value: 'd' }
          ]
        }).then(function (v) {
          if (v === 'h') ui.catSetHidden(kind, c.id, !hidden);
          else if (v === 'u') ui.catMove(kind, c.id, -1);
          else if (v === 'd') ui.catMove(kind, c.id, 1);
          if (v) rerender('c' + c.id);
        });
      }

      R.categories = function () {
        panel.appendChild(head(t('settings.categories')));
        var tabs = el('div.st-tabs');
        ['live', 'movie', 'series'].forEach(function (k) {
          var b = btn(t(KIND_LABEL[k]), st.kind === k ? 'on' : '', function () { st.kind = k; st.checked = {}; st.filter = ''; rerender('kt' + k); }, 'kt' + k);
          tabs.appendChild(b);
        });
        panel.appendChild(tabs);
        var hid = ui.catHidden(st.kind);
        var all = ui.catOrdered(st.kind);
        if (!st.checked) st.checked = {};
        // « Cocher par mot » filtre aussi la liste : seules les catégories trouvées restent affichées
        var fw = st.multi && st.filter ? util.norm(st.filter) : '';
        var cats = fw ? all.filter(function (c) { return util.norm(c.name).indexOf(fw) >= 0; }) : all;
        function checkedIds() {
          return cats.filter(function (c) { return st.checked[c.id]; }).map(function (c) { return c.id; });
        }
        function bulkApply(hide) {
          var ids = checkedIds();
          if (!ids.length) return;
          ui.catSetHiddenMany(st.kind, ids, hide);
          st.checked = {};
          ui.toast(t(hide ? 'settings.bulkHidden' : 'settings.bulkShown', { n: ids.length }));
          rerender(hide ? 'bk-hide' : 'bk-show');
        }
        var bulk = el('div.st-bulk');
        if (!st.multi) {
          bulk.appendChild(btn(t('settings.multi'), '', function () { st.multi = true; st.checked = {}; rerender('bk-all'); }, 'bk-multi'));
        } else {
          bulk.appendChild(btn(t('settings.checkAll'), '', function () {
            cats.forEach(function (c) { st.checked[c.id] = true; });
            rerender('bk-all');
          }, 'bk-all'));
          bulk.appendChild(btn(t('settings.uncheckAll'), '', function () { st.checked = {}; rerender('bk-none'); }, 'bk-none'));
          bulk.appendChild(btn(t('settings.checkWord'), '', function () {
            ui.keyboard(st.filter || '', { title: t('settings.checkWord') }).then(function (v) {
              var w = util.norm(v);
              if (v !== null && v !== undefined && w) {
                st.filter = String(v).trim();
                all.forEach(function (c) { if (util.norm(c.name).indexOf(w) >= 0) st.checked[c.id] = true; });
              }
              rerender('bk-word');
            });
          }, 'bk-word'));
          if (st.filter) {
            bulk.appendChild(btn(t('settings.clearFilter', { w: st.filter }), 'on', function () { st.filter = ''; rerender('bk-word'); }, 'bk-filter'));
          }
          bulk.appendChild(btn(t('settings.hideSel'), '', function () { bulkApply(true); }, 'bk-hide'));
          bulk.appendChild(btn(t('settings.showSel'), '', function () { bulkApply(false); }, 'bk-show'));
          bulk.appendChild(btn(t('settings.multiDone'), 'primary', function () { st.multi = false; st.checked = {}; st.filter = ''; rerender('bk-multi'); }, 'bk-done'));
          bulk.appendChild(el('span.st-count', { text: t('settings.checkedCount', { n: checkedIds().length }) }));
        }
        panel.appendChild(bulk);
        if (!cats.length) panel.appendChild(note(fw ? t('settings.filterNone', { w: st.filter }) : t('browse.empty')));
        cats.forEach(function (c) {
          var h = hid.indexOf(c.id) >= 0;
          var on = !!(st.multi && st.checked[c.id]);
          var b = el('button.st-row.st-catrow' + (h ? '.hidden' : '') + (on ? '.checked' : ''), { 'data-focus': '', type: 'button', 'data-key': 'c' + c.id }, [
            st.multi ? el('span.st-check', { text: on ? '☑' : '☐' }) : null,
            el('span.st-eye', { text: h ? '✕' : '✓' }),
            el('span.st-row-l', { text: c.name }),
            h ? el('span.st-row-r', { text: t('settings.hidden') }) : null
          ]);
          b._cat = c;
          b.addEventListener('click', function () {
            if (st.multi) { toggleChecked(c.id); rerender('c' + c.id); } else catAction(st.kind, c);
          });
          panel.appendChild(b);
        });
      };

      function toggleChecked(id) {
        if (!st.checked) st.checked = {};
        if (st.checked[id]) delete st.checked[id]; else st.checked[id] = true;
      }
      root._toggleChecked = toggleChecked;

      R.live = function () {
        panel.appendChild(head(t('settings.liveChannels')));
        var s = IPTV.store.get('settings') || {};
        var on = s.groupQualities !== false;
        panel.appendChild(btn(t(on ? 'settings.groupOn' : 'settings.groupOff'), on ? 'on' : '', function () {
          var s2 = IPTV.store.get('settings') || {};
          s2.groupQualities = !on;
          IPTV.store.set('settings', s2);
          IPTV.catalog.regroup();
          rerender('grp');
        }, 'grp'));
        panel.appendChild(note(t('settings.groupNote')));
        panel.appendChild(head(t('settings.defaultQuality')));
        var cur = s.liveQuality || 'best';
        [['best', t('settings.qBest')], ['4K', '4K'], ['FHD', 'FHD'], ['HD', 'HD'], ['SD', 'SD']].forEach(function (q) {
          panel.appendChild(btn(q[1], cur === q[0] ? 'on' : '', function () {
            var s3 = IPTV.store.get('settings') || {};
            s3.liveQuality = q[0];
            IPTV.store.set('settings', s3);
            rerender('lq' + q[0]);
          }, 'lq' + q[0]));
        });
        if (s.chanQuality && Object.keys(s.chanQuality).length) {
          panel.appendChild(btn(t('settings.forgetQualities'), 'danger', function () {
            var s4 = IPTV.store.get('settings') || {};
            delete s4.chanQuality;
            IPTV.store.set('settings', s4);
            ui.toast(t('settings.qualitiesForgotten'));
            rerender('lqbest');
          }, 'cqrm'));
        }
      };

      R.likes = function () {
        panel.appendChild(head(t('likes.title')));
        var p = IPTV.profiles.current();
        var n = p ? IPTV.profiles.likes(p.id).length : 0;
        panel.appendChild(note(n ? t('likes.count', { n: n }) : t('likes.none')));
        panel.appendChild(btn(t('likes.title'), 'primary', function () {
          if (!p) return;
          ui.show('likes', { profileId: p.id });
        }, 'likes'));
        // Langue des recommandations (accueil : Recommandé, Parce que…, Ajoutés récemment)
        var s = IPTV.store.get('settings', {}) || {}, fr = (s.recoLang || 'fr') === 'fr';
        panel.appendChild(head(t('recoLang.title')));
        panel.appendChild(note(t('recoLang.note')));
        panel.appendChild(btn(t(fr ? 'recoLang.fr' : 'recoLang.all'), fr ? 'on' : '', function () {
          var s2 = IPTV.store.get('settings', {}) || {};
          s2.recoLang = fr ? 'all' : 'fr';
          IPTV.store.set('settings', s2);
          bus.emit('catalog:updated', { fresh: false }); // l'accueil recalcule ses rangées
          rerender('recoLang');
        }, 'recoLang'));
      };

      R.kids = function () {
        panel.appendChild(head(t('settings.kidCats')));
        if (!st.kidSel) { st.kidSel = {}; IPTV.kids.allowedList().forEach(function (id) { st.kidSel[id] = true; }); }
        var bar = el('div.st-tabs', {}, [
          btn(t('settings.auto'), '', function () {
            IPTV.kids.resetAuto();
            st.kidSel = null;
            ui.toast(t('settings.autoDone'));
            rerender('auto');
          }, 'auto'),
          btn(t('btn.save'), 'primary', function () {
            var ids = [];
            Object.keys(st.kidSel).forEach(function (k) { if (st.kidSel[k]) ids.push(k); });
            IPTV.kids.setAllowed(ids);
            ui.toast(t('settings.saved'));
          }, 'save')
        ]);
        panel.appendChild(bar);
        ['live', 'movie', 'series'].forEach(function (k) {
          IPTV.catalog.allCategories(k).forEach(function (c) {
            var on = !!st.kidSel[c.id];
            var b = el('button.st-row' + (on ? '.checked' : ''), { 'data-focus': '', type: 'button', 'data-key': 'k' + c.id }, [
              el('span.st-box', { text: on ? '✓' : '' }),
              el('span.st-row-l', { text: c.name }),
              el('span.st-row-r', { text: t(KIND_LABEL[k]) })
            ]);
            b.addEventListener('click', function () {
              st.kidSel[c.id] = !st.kidSel[c.id];
              b.classList.toggle('checked', !!st.kidSel[c.id]);
              b.firstChild.textContent = st.kidSel[c.id] ? '✓' : '';
            });
            panel.appendChild(b);
          });
        });
      };

      function changePin() {
        var pp = IPTV.profiles.parentPin;
        var step = pp.isSet()
          ? ui.pinPrompt(t('pin.old'), { check: pp.check }).then(function (p) { return p !== null; })
          : Promise.resolve(true);
        step.then(function (ok) {
          if (!ok) return;
          ui.pinPrompt(t('pin.new')).then(function (a) {
            if (a === null) return;
            ui.pinPrompt(t('pin.confirm')).then(function (b) {
              if (b === null) return;
              if (a !== b) { ui.toast(t('pin.mismatch')); return; }
              pp.set(a);
              ui.toast(t('pin.changed'));
            });
          });
        });
      }

      R.pin = function () {
        panel.appendChild(head(t('settings.pin')));
        panel.appendChild(btn(t('settings.parentPin'), 'primary', changePin));
      };

      R.refresh = function () {
        panel.appendChild(head(t('settings.refresh')));
        var b = btn(t('settings.refresh'), 'primary', function () {
          ui.refreshPlaylist(b, { label: t('settings.refresh') });
        });
        panel.appendChild(b);
      };

      function showExport() {
        var code = IPTV.store.exportAll();
        var box = el('div.code-box', { 'data-focus': '' }, [el('div.code-txt', { text: code })]);
        var wrap = el('div', {}, [el('div.st-note', { text: t('settings.exportHelp') }), box]);
        ui.popup({
          title: t('settings.exportCode'), body: wrap,
          buttons: [{ label: t('btn.close'), value: null }],
          onKey: function (code2) {
            var K = nav.KEYS, f = nav.current();
            if (f !== box) return false;
            var max = box.scrollHeight - box.clientHeight;
            if (code2 === K.DOWN && box.scrollTop < max - 1) { box.scrollTop = Math.min(max, box.scrollTop + 160); return true; }
            if (code2 === K.UP && box.scrollTop > 0) { box.scrollTop = Math.max(0, box.scrollTop - 160); return true; }
            return false;
          }
        });
      }

      function afterImport() {
        ui.toast(t('settings.importDone'));
        setTimeout(function () { location.reload(); }, 900);
      }

      var LAST_IP = 'transfer.lastIp';
      function sendTransfer() {
        var last = IPTV.store.get(LAST_IP) || '192.168.';
        ui.keyboard(last, { title: t('transfer.ipTitle') }).then(function (v) {
          var ip = String(v || '').trim();
          if (!ip) return;
          if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) { ui.toast(t('transfer.badIp'), 5000); return; }
          IPTV.store.set(LAST_IP, ip);
          var ld = ui.loading(t('transfer.sending'));
          IPTV.app.sendTransfer(ip).then(function () {
            ld.close(); ui.toast(t('transfer.sent'), 6000);
          }, function (e) { ld.close(); ui.toast(errMsg(e), 7000); });
        });
      }

      function receiveTransfer() {
        var ip = AndroidApp.ip() || '?';
        var h = {};
        IPTV.app.setReceiver({
          onData: function (str, from) {
            IPTV.app.setReceiver(null);
            if (h.close) h.close(null);
            ui.popup({
              title: t('transfer.confirmTitle'),
              body: t('transfer.confirm', { from: from }),
              buttons: [{ label: t('transfer.replace'), value: true, primary: true }, { label: t('btn.cancel'), value: null }]
            }).then(function (ok) {
              if (!ok) return;
              if (IPTV.store.importAll(str)) afterImport(); else ui.toast(t('settings.importError'));
            });
          }
        });
        ui.popup({
          title: t('transfer.receive'), handle: h,
          body: t('transfer.waiting', { ip: ip }),
          buttons: [{ label: t('btn.cancel'), value: null }]
        }).then(function () { IPTV.app.setReceiver(null); }); // Annuler / Retour : plus rien n'est accepté
      }

      // Synchronisation avec l'autre TV : le Chromecast est le relais, la Samsung lui parle
      R.sync = function () {
        var S = IPTV.sync, on = IPTV.store.get('sync.on', false) === true;
        panel.appendChild(head(t('sync.title')));
        panel.appendChild(note(t('sync.note')));
        // Deux Google TV : l'une est le relais, l'autre se connecte à elle (réglage par TV)
        if (window.AndroidApp && AndroidApp.syncGet) {
          var asClient = IPTV.store.get('sync.client', false) === true;
          panel.appendChild(btn(t(asClient ? 'sync.modeClient' : 'sync.modeHub'), '', function () {
            IPTV.store.set('sync.client', !asClient);
            rerender('sync-mode');
          }, 'sync-mode'));
        }
        if (S.isHub()) {
          panel.appendChild(note(t('sync.hubIs', { ip: AndroidApp.ip() || '?' })));
          var pk = AndroidApp.syncKey ? String(AndroidApp.syncKey() || '') : '';
          if (pk) panel.appendChild(el('p.st-big', { text: t('sync.keyIs', { key: pk.slice(0, 4) + '-' + pk.slice(4) }) }));
        } else {
          var ip = IPTV.store.get('sync.hub', '');
          // Recherche sur le Wi-Fi (le Chromecast peut changer d'adresse) ; elle est aussi refaite seule si le relais ne répond plus
          var fb = btn(t('sync.find'), ip ? '' : 'primary', function () {
            fb.textContent = t('sync.finding');
            S.discover().then(function (found) {
              if (!panel.isConnected) return;
              if (!found) { ui.toast(t('sync.notFound'), 6000); rerender('sync-find'); return; }
              IPTV.store.set('sync.on', true);
              ui.toast(t('sync.found', { ip: found }), 4000);
              rerender('sync-now');
              S.now();
            });
          }, 'sync-find');
          panel.appendChild(fb);
          if (window.SHELL_EDITION === 'public') {
            var sk = S.key();
            panel.appendChild(btn(sk ? t('sync.keySet', { key: sk.slice(0, 4) + '-' + sk.slice(4) }) : t('sync.keyEnter'), sk ? '' : 'primary', function () {
              ui.keyboard(sk, { title: t('sync.keyTitle') }).then(function (v) {
                if (v === null || v === undefined) return;
                S.setKey(v);
                rerender('sync-key');
                S.now();
              });
            }, 'sync-key'));
          }
          panel.appendChild(btn(ip ? t('sync.hubIp', { ip: ip }) : t('sync.setHub'), '', function () {
            ui.keyboard(ip || '192.168.', { title: t('sync.hubTitle') }).then(function (v) {
              var nip = String(v || '').trim();
              if (!nip) return;
              if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(nip)) { ui.toast(t('transfer.badIp'), 5000); return; }
              IPTV.store.set('sync.hub', nip);
              IPTV.store.set('sync.on', true);
              rerender('sync-now');
              S.now();
            });
          }, 'sync-hub'));
        }
        panel.appendChild(btn(t(on ? 'sync.on' : 'sync.off'), on ? 'primary' : '', function () {
          IPTV.store.set('sync.on', !on);
          rerender('sync-toggle');
          if (!on) S.now();
        }, 'sync-toggle'));
        if (S.enabled()) {
          var b = btn(t('sync.now'), '', function () {
            b.textContent = t('sync.running');
            S.now(true).then(function (ok) {
              if (!panel.isConnected) return;
              ui.toast(t(ok ? 'sync.done' : 'sync.failed', { err: S.status().err }), 5000);
              rerender('sync-now');
            });
          }, 'sync-now');
          panel.appendChild(b);
          var st = S.status();
          panel.appendChild(note(st.err ? t('sync.failed', { err: st.err }) :
            st.ok ? t('sync.last', { time: util.fmtClock(st.ok) }) : ''));
        }
        tuto('sync.tutoTitle', window.AndroidApp ? ['sync.t1', 'sync.t2', 'sync.t3', 'sync.t4', 'sync.t5'] : ['sync.s1', 'sync.s2', 'sync.s3']);
      };

      // Mode Noël et niveau d'animation (par profil)
      R.season = function () {
        panel.appendChild(head(t('xmas.section')));
        var X = IPTV.xmas;
        function choice(titleKey, values, current, labelPrefix, apply, key) {
          panel.appendChild(note(t(titleKey)));
          values.forEach(function (v) {
            panel.appendChild(btn(t(labelPrefix + v), current === v ? 'primary' : '', function () {
              apply(v);
              rerender(key + v);
            }, key + v));
          });
        }
        choice('xmas.modeTitle', ['auto', 'on', 'off'], X.mode(), 'xmas.mode.', X.setMode, 'xm-');
        panel.appendChild(note(t('xmas.modeNote')));
        choice('xmas.animTitle', ['full', 'reduced', 'off'], X.anim(), 'xmas.anim.', X.setAnim, 'xa-');
      };

      R.backup = function () {
        panel.appendChild(head(t('settings.backup')));
        panel.appendChild(btn(t('settings.export'), 'primary', showExport));
        // Fichier : clé USB / Documents sur Samsung, téléchargement dans le navigateur ; rien sur Google TV (pas d'accès fichiers)
        var fileOk = !!(window.tizen && tizen.filesystem) || !window.AV;
        if (fileOk && IPTV.app && IPTV.app.exportToFile) {
          panel.appendChild(btn(t('settings.exportFile'), '', function () {
            IPTV.app.exportToFile().then(function (p) { ui.toast(t('settings.exportedTo', { path: p })); }, function (e) { ui.toast(errMsg(e), 5000); });
          }));
        }
        // Transfert direct vers / depuis l'autre TV (même Wi-Fi)
        panel.appendChild(btn(t('transfer.send'), '', sendTransfer));
        if (IPTV.app.canReceive()) panel.appendChild(btn(t('transfer.receive'), '', receiveTransfer));
        panel.appendChild(btn(t('settings.importCode'), '', function () {
          ui.keyboard('', { title: t('settings.exportCode') }).then(function (v) {
            if (v === null || !String(v).trim()) return;
            if (IPTV.store.importAll(String(v).trim())) afterImport(); else ui.toast(t('settings.importError'));
          });
        }));
        if (fileOk && IPTV.app && IPTV.app.importFromFile) {
          panel.appendChild(btn(t('settings.importFile'), '', function () {
            IPTV.app.importFromFile().then(afterImport, function (e) { ui.toast(errMsg(e), 5000); });
          }));
        }
        if (IPTV.app.canReceive()) tuto('bk.tutoTitle', ['bk.t1', 'bk.t2', 'bk.t3', 'bk.t4']);
      };

      R.profile = function () {
        panel.appendChild(head(t('settings.switchProfile')));
        panel.appendChild(btn(t('settings.switchProfile'), 'primary', function () {
          if (IPTV.app && IPTV.app.showProfiles) IPTV.app.showProfiles(); else ui.reset('profiles');
        }));
      };

      function renderSection() {
        panel.textContent = '';
        (R[st.sec] || R.version)();
        ui.colorHints(st.sec === 'categories'
          ? [{ color: 'green', label: t(st.multi ? 'hint.check' : 'hint.hide') }, { color: 'yellow', label: t('hint.up') }, { color: 'blue', label: t('hint.down') }]
          : null);
      }

      function selectSection(id) {
        if (id === st.sec) return;
        st.sec = id;
        Object.keys(secBtns).forEach(function (k) { secBtns[k].classList.toggle('sel', k === id); });
        renderSection();
        panel.scrollTop = 0;
      }

      SECTIONS.forEach(function (s) {
        var b = el('button.st-sec' + (s.id === st.sec ? '.sel' : ''), { 'data-focus': '', type: 'button', 'data-sec': s.id, text: t(s.label) });
        b.addEventListener('click', function () {
          selectSection(s.id);
          var f = panel.querySelector('[data-focus]');
          if (f) nav.focus(f);
        });
        secBtns[s.id] = b;
        secBox.appendChild(b);
      });

      var secTimer = null;
      function onFocus(f) {
        if (!root.isConnected) return;
        if (f && f.hasAttribute && f.hasAttribute('data-sec') && secBox.contains(f)) {
          clearTimeout(secTimer);
          secTimer = setTimeout(function () { selectSection(f.getAttribute('data-sec')); }, 120);
        }
      }
      bus.on('nav:focus', onFocus);

      root._st = st;
      root._rerender = rerender;
      root._render = renderSection;
      renderSection();
      return root;
    },

    onShow: function (root) {
      active = root;
      root._render();
      if (IPTV.kids.active() && !root._verified) {
        setTimeout(function () {
          if (Date.now() - (ui.parentAt || 0) < 20000) { root._verified = true; return; }
          ui.requireParent().then(function (ok) {
            if (ok) { root._verified = true; return; }
            if (!ui.back()) ui.show('home', {}, { replace: true });
          });
        }, 0);
      }
    },

    onHide: function () { active = null; },

    onKey: function (code) {
      if (!active || active._st.sec !== 'categories') return false;
      var K = nav.KEYS, f = nav.current();
      if (!f || !f._cat || !active.contains(f)) return false;
      var c = f._cat, kind = active._st.kind;
      if (code === K.GREEN && active._st.multi) { active._toggleChecked(c.id); active._rerender('c' + c.id); return true; }
      if (code === K.GREEN) { ui.catSetHidden(kind, c.id, ui.catHidden(kind).indexOf(c.id) < 0); active._rerender('c' + c.id); return true; }
      if (code === K.YELLOW) { ui.catMove(kind, c.id, -1); active._rerender('c' + c.id); return true; }
      if (code === K.BLUE) { ui.catMove(kind, c.id, 1); active._rerender('c' + c.id); return true; }
      return false;
    },

    onBack: function () {
      var f = nav.current(), cur = ui.current();
      if (!f || !cur) return false;
      var root = cur.el;
      if (f.closest('.st-panel')) {
        var s = root.querySelector('.st-sec.sel');
        if (s) { nav.focus(s); return true; }
        return false;
      }
      if (!ui.back()) ui.show('home', {}, { replace: true });
      return true;
    }
  };
})(window.IPTV);
