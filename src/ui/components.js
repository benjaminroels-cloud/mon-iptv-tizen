(function (IPTV) {
  'use strict';

  var el = IPTV.util.el;
  var nav = IPTV.nav;
  function t(k, v) { return IPTV.i18n ? IPTV.i18n.t(k, v) : k; }

  var ui = IPTV.ui = IPTV.ui || {};
  ui.screens = ui.screens || {};
  ui.root = ui.root || null;

  function host() { return ui.root || document.body; }
  function log(e) { if (window.console) console.error('[ui]', e); }

  ui.init = function (rootEl) {
    ui.root = rootEl;
    rootEl.classList.add('ui-root');
    ui.applyTheme();
  };

  ui.applyTheme = function () {
    var p = IPTV.profiles && IPTV.profiles.current ? IPTV.profiles.current() : null;
    document.body.classList.toggle('kid', !!(p && p.type === 'kid'));
  };

  // =====================================================================
  // Écrans : pile d'historique
  // =====================================================================
  var stack = [];
  var MAX_HISTORY = 20;

  function focusIndex(entry, f) {
    var list = entry.el.querySelectorAll('[data-focus]');
    for (var i = 0; i < list.length; i++) if (list[i] === f) return i;
    return -1;
  }

  function saveFocus(entry) {
    var f = nav.current();
    if (!f || !entry.el || !entry.el.contains(f)) return null;
    return { el: f, id: f._item ? f._item.id : null, idx: focusIndex(entry, f) };
  }

  function findById(root, id) {
    var list = root.querySelectorAll('[data-item-id]');
    for (var i = 0; i < list.length; i++) if (list[i]._item && list[i]._item.id === id) return list[i];
    return null;
  }

  // Positions de défilement : display:none les fait perdre
  function saveScroll(entry) {
    var out = [{ el: entry.el, l: entry.el.scrollLeft, t: entry.el.scrollTop }];
    var list = entry.el.querySelectorAll('[data-scroll-x],[data-scroll-y]');
    for (var i = 0; i < list.length; i++) out.push({ el: list[i], l: list[i].scrollLeft, t: list[i].scrollTop });
    return out;
  }

  function restoreScroll(entry) {
    var s = entry.scroll;
    if (!s) return;
    for (var i = 0; i < s.length; i++) {
      if (s[i].l) s[i].el.scrollLeft = s[i].l;
      if (s[i].t) s[i].el.scrollTop = s[i].t;
    }
  }

  function restoreFocus(entry) {
    var s = entry.saved, target = null, i, list;
    if (!s) return false;
    if (s.el && s.el.isConnected) target = s.el;
    if (!target && s.id) {
      target = findById(entry.el, s.id);
      if (!target) {
        // rendu par morceaux : étendre rangées / grille jusqu'à l'élément
        list = entry.el.querySelectorAll('[data-row]');
        for (i = 0; i < list.length && !target; i++) {
          if (list[i].ensureItem && list[i].ensureItem(s.id)) target = findById(list[i], s.id);
        }
        if (!target && entry.el._ensureItem && entry.el._ensureItem(s.id)) target = findById(entry.el, s.id);
      }
    }
    if (!target && s.idx >= 0) target = entry.el.querySelectorAll('[data-focus]')[s.idx] || null;
    if (target) { nav.focus(target); return true; }
    return false;
  }

  function hideEntry(entry) {
    if (!entry.layer) return;
    try { if (entry.scr.onHide) entry.scr.onHide(); } catch (e) { log(e); }
    entry.saved = saveFocus(entry);
    if (entry.el) entry.scroll = saveScroll(entry);
    nav.remove(entry.layer, true);
    entry.layer = null;
  }

  function detach(entry, keepEntryEl) {
    if (!entry.el) return;
    if (keepEntryEl) { entry.el.style.display = 'none'; return; }
    if (entry.el.parentNode) entry.el.parentNode.removeChild(entry.el);
    entry.el = null;
  }

  function mount(entry, restore) {
    var scr = entry.scr;
    var kept = !!entry.el;
    try {
      if (!entry.el) {
        entry.el = scr.render(entry.params);
        entry.el.classList.add('screen');
      }
    } catch (e) {
      log(e);
      ui.toast(t('error.generic'));
      return;
    }
    if (!entry.el.parentNode) host().appendChild(entry.el);
    entry.el.style.display = '';
    if (restore && kept) restoreScroll(entry);
    entry.layer = {
      root: entry.el,
      onKey: function (code, e) { return scr.onKey ? scr.onKey(code, e) === true : false; },
      onBack: function () {
        if (scr.onBack && scr.onBack() === true) return true;
        if (stack.length > 1) ui.back(); else IPTV.bus.emit('ui:exit');
        return true;
      }
    };
    nav.push(entry.layer);
    try { if (scr.onShow) scr.onShow(entry.el, entry.params, restore && kept); } catch (e2) { log(e2); }
    if (restore && kept) { try { ui.refreshBadges(entry.el); } catch (e3) { log(e3); } }
    var ok = restore ? restoreFocus(entry) : false;
    if (!ok) nav.focusFirst(entry.el);
  }

  ui.show = function (name, params, opts) {
    opts = opts || {};
    var scr = ui.screens[name];
    if (!scr) { log('écran inconnu: ' + name); return; }
    var cur = stack[stack.length - 1];
    if (cur) {
      hideEntry(cur);
      if (opts.replace) { detach(cur, false); stack.pop(); } else detach(cur, !!cur.scr.keepAlive);
    }
    while (stack.length >= MAX_HISTORY) { var old = stack.shift(); detach(old, false); }
    var entry = { name: name, params: params || {}, scr: scr, el: null, layer: null, saved: null };
    stack.push(entry);
    ui.colorHints(null);
    ui.applyTheme();
    mount(entry, false);
    return entry.el;
  };

  ui.back = function () {
    if (stack.length < 2) return false;
    var cur = stack.pop();
    hideEntry(cur);
    detach(cur, false);
    var prev = stack[stack.length - 1];
    ui.colorHints(null);
    ui.applyTheme();
    mount(prev, true);
    return true;
  };

  ui.reset = function (name, params) {
    while (stack.length) {
      var e = stack.pop();
      hideEntry(e);
      detach(e, false);
    }
    return ui.show(name, params);
  };

  ui.current = function () {
    var e = stack[stack.length - 1];
    return e ? { name: e.name, params: e.params, el: e.el, screen: e.scr } : null;
  };

  // =====================================================================
  // Toast
  // =====================================================================
  var toasts = null;
  ui.toast = function (text, ms) {
    ms = ms || 3500;
    if (!toasts || toasts.parentNode !== host()) {
      toasts = el('div.toasts');
      host().appendChild(toasts);
    }
    var n = el('div.toast', { text: text });
    toasts.appendChild(n);
    requestAnimationFrame(function () { requestAnimationFrame(function () { n.classList.add('in'); }); });
    setTimeout(function () {
      n.classList.remove('in');
      setTimeout(function () { if (n.parentNode) n.parentNode.removeChild(n); }, 300);
    }, ms);
    return n;
  };

  // =====================================================================
  // Modale générique
  // =====================================================================
  function openModal(content, o) {
    var overlay = el('div.overlay', {}, content);
    host().appendChild(overlay);
    var layer = { root: overlay, focusFirst: true, onKey: o.onKey, onBack: o.onBack };
    nav.push(layer);
    requestAnimationFrame(function () { overlay.classList.add('in'); });
    return {
      overlay: overlay,
      close: function () {
        nav.remove(layer);
        if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
      }
    };
  }

  function button(label, attrs, onclick) {
    var b = el('button.btn', Object.assign({ 'data-focus': '', type: 'button', text: label }, attrs || {}));
    b.addEventListener('click', onclick);
    return b;
  }

  // =====================================================================
  // Popup
  // =====================================================================
  ui.popup = function (o) {
    o = o || {};
    return new Promise(function (resolve) {
      var done = false, modal;
      function close(v) {
        if (done) return;
        done = true;
        modal.close();
        resolve(v === undefined ? null : v);
      }
      if (o.handle) o.handle.close = close; // fermeture par le code appelant (ex. réception d'un transfert)
      var box = el('div.popup');
      if (o.title) box.appendChild(el('h2.popup-title', { text: o.title }));
      if (o.body) {
        if (typeof o.body === 'string') box.appendChild(el('div.popup-body', { text: o.body }));
        else box.appendChild(el('div.popup-body', {}, o.body));
      }
      var firstItem = null, primary = null;
      if (o.list && o.list.length) {
        var list = el('div.popup-list', { 'data-scroll-y': '' });
        o.list.forEach(function (it, i) {
          var kids = [];
          if (it.image) kids.push(el('img.popup-item-img', { src: it.image, alt: '' }));
          kids.push(el('div.popup-item-text', {}, [
            el('div.popup-item-label', { text: it.label || '' }),
            it.sub ? el('div.popup-item-sub', { text: it.sub }) : null
          ]));
          var b = el('button.popup-item', { 'data-focus': '', type: 'button' }, kids);
          b.addEventListener('click', function () {
            var r = it.action ? it.action() : undefined;
            close(it.value !== undefined ? it.value : (r !== undefined ? r : i));
          });
          if (!firstItem) firstItem = b;
          list.appendChild(b);
        });
        box.appendChild(list);
      }
      if (o.buttons && o.buttons.length) {
        var bar = el('div.popup-buttons');
        o.buttons.forEach(function (bt) {
          var b = button(bt.label, { class: 'btn' + (bt.primary ? ' primary' : '') }, function () {
            if (bt.action) bt.action();
            close(bt.value !== undefined ? bt.value : bt.label);
          });
          if (bt.primary && !primary) primary = b;
          bar.appendChild(b);
        });
        box.appendChild(bar);
      }
      var af = primary || firstItem || box.querySelector('[data-focus]');
      if (af) af.setAttribute('data-autofocus', '');
      var dismissable = o.dismissable !== false;
      modal = openModal(box, {
        onKey: function (code, e) { return o.onKey ? o.onKey(code, e) === true : false; },
        onBack: function () { if (dismissable) close(null); return true; }
      });
      if (!af) { /* popup sans élément focusable : Retour la ferme */ }
    });
  };

  // =====================================================================
  // PIN
  // =====================================================================
  ui.pinPrompt = function (title, o) {
    o = o || {};
    var len = o.length || 4;
    return new Promise(function (resolve) {
      var digits = '', done = false, modal;
      var boxes = [];
      var boxRow = el('div.pin-boxes');
      for (var i = 0; i < len; i++) { var b = el('div.pin-box', {}, el('span.pin-dot')); boxes.push(b); boxRow.appendChild(b); }
      function paint() { boxes.forEach(function (x, k) { x.classList.toggle('filled', k < digits.length); }); }
      function close(v) { if (done && v === null) return; done = true; modal.close(); resolve(v); }
      function add(d) {
        if (done || digits.length >= len) return;
        digits += d; paint();
        if (digits.length < len) return;
        // o.check : mauvais code → on vide et on reste ouvert pour réessayer
        if (o.check && !o.check(digits)) {
          done = true;
          setTimeout(function () { digits = ''; done = false; paint(); titleEl.textContent = t('pin.wrong'); titleEl.classList.add('pin-error'); }, 160);
          return;
        }
        done = true; setTimeout(function () { modal.close(); resolve(digits); }, 160);
      }
      function del() { if (done) return; digits = digits.slice(0, -1); paint(); }

      var pad = el('div.pin-pad');
      ['1', '2', '3', '4', '5', '6', '7', '8', '9'].forEach(function (d) {
        pad.appendChild(button(d, { class: 'btn pin-key' + (d === '5' ? '' : '') , 'data-autofocus': d === '5' ? '' : null }, function () { add(d); }));
      });
      pad.appendChild(button(t('kb.delete'), { class: 'btn pin-key pin-small' }, del));
      pad.appendChild(button('0', { class: 'btn pin-key' }, function () { add('0'); }));
      pad.appendChild(button(t('btn.cancel'), { class: 'btn pin-key pin-small' }, function () { close(null); }));

      var titleEl = el('h2.popup-title', { text: title || t('pin.enter') });
      var box = el('div.popup.pin-popup', {}, [titleEl, boxRow, pad]);
      modal = openModal(box, {
        onKey: function (code, e) {
          if (code >= 48 && code <= 57) { add(String.fromCharCode(code)); return true; }
          if (e && e.keyCode === 8) { del(); return true; }
          return false;
        },
        onBack: function () { close(null); return true; }
      });
    });
  };

  ui.requireParent = function () {
    var pp = IPTV.profiles && IPTV.profiles.parentPin;
    if (!pp || !pp.isSet()) return Promise.resolve(true);
    return ui.pinPrompt(t('pin.parent'), { check: pp.check }).then(function (pin) {
      if (pin === null) return false;
      ui.parentAt = Date.now();
      return true;
    });
  };

  // =====================================================================
  // Clavier AZERTY
  // =====================================================================
  var KB_ROWS = [
    '1234567890'.split(''),
    'azertyuiop'.split(''),
    'qsdfghjklm'.split(''),
    ['w', 'x', 'c', 'v', 'b', 'n', '.', '-', '_', '@'],
    [':', '/', '?', '=', '&', '%', { txt: '.com', w: 2 }, { txt: 'https://', w: 2 }]
  ];

  ui.keyboard = function (initial, o) {
    o = o || {};
    return new Promise(function (resolve) {
      var text = String(initial || ''), caps = false, reveal = false, done = false, modal;
      var field = el('div.kb-field');
      var letterKeys = [];

      function paint() {
        var shown = o.secret && !reveal ? new Array(text.length + 1).join('•') : text;
        field.textContent = '';
        field.appendChild(document.createTextNode(shown));
        field.appendChild(el('span.kb-caret'));
        if (o.onChange) { try { o.onChange(text); } catch (e) { log(e); } }
      }
      function add(s) { text += s; paint(); }
      function del() { text = text.slice(0, -1); paint(); }
      function finish(v) { if (done) return; done = true; try { native.blur(); } catch (e) { /* rien */ } modal.close(); resolve(v); }

      var grid = el('div.kb-grid');
      KB_ROWS.forEach(function (row) {
        row.forEach(function (k) {
          var label = typeof k === 'string' ? k : k.txt;
          var span = typeof k === 'string' ? 1 : k.w;
          var b = button(label, { class: 'btn kb-key', style: span > 1 ? { gridColumn: 'span ' + span } : null }, function () {
            if (typeof k === 'string') add(caps && /[a-z]/.test(k) ? k.toUpperCase() : k); else add(k.txt);
          });
          if (typeof k === 'string' && /[a-z]/.test(k)) { b._base = k; letterKeys.push(b); }
          if (k === 'a') b.setAttribute('data-autofocus', '');
          grid.appendChild(b);
        });
      });
      var shiftBtn = button(t('kb.shift'), { class: 'btn kb-key kb-wide', style: { gridColumn: 'span 2' } }, function () {
        caps = !caps;
        shiftBtn.classList.toggle('on', caps);
        letterKeys.forEach(function (b) { b.textContent = caps ? b._base.toUpperCase() : b._base; });
      });
      grid.appendChild(shiftBtn);
      grid.appendChild(button(t('kb.space'), { class: 'btn kb-key kb-wide', style: { gridColumn: 'span 2' } }, function () { add(' '); }));
      grid.appendChild(button(t('kb.delete'), { class: 'btn kb-key kb-wide', style: { gridColumn: 'span 2' } }, del));
      grid.appendChild(button(t('btn.cancel'), { class: 'btn kb-key kb-wide', style: { gridColumn: 'span 2' } }, function () { finish(null); }));
      grid.appendChild(button(t('kb.ok'), { class: 'btn kb-key kb-wide primary', style: { gridColumn: 'span 2' } }, function () { finish(text); }));

      // Clavier du téléphone : vrai champ de saisie, piloté par le clavier système de la TV
      // (appli Google TV ou SmartThings sur le téléphone : taper ou coller)
      var native = el('input.kb-native', { type: o.secret ? 'password' : 'text', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false' });
      native.addEventListener('input', function () { text = native.value; paint(); });
      var phoneBtn = button(t('kb.phone'), { class: 'btn kb-phone' }, function () {
        native.value = text;
        native.type = o.secret && !reveal ? 'password' : 'text';
        head.classList.add('native');
        native.focus();
      });

      var head = el('div.kb-head', {}, [field, native, phoneBtn]);
      if (o.secret) {
        var eye = button(t('kb.show'), { class: 'btn kb-eye' }, function () {
          reveal = !reveal; eye.textContent = reveal ? t('kb.hide') : t('kb.show');
          native.type = reveal ? 'text' : 'password';
          paint();
        });
        head.appendChild(eye);
      }
      var box = el('div.kb', {}, [o.title ? el('h2.kb-title', { text: o.title }) : null, head,
        el('div.kb-phonehelp', { text: t('kb.phoneHelp') }), grid]);
      modal = openModal(box, {
        onKey: function (code, e) {
          // Champ natif : « Entrée » du clavier système (ou OK) valide la saisie
          if (e && e.target === native) {
            if (code === IPTV.nav.KEYS.ENTER) { native.blur(); finish(native.value); return true; }
            return false;
          }
          if (e) {
            if (e.keyCode === 8) { del(); return true; }
            if (e.key && e.key.length === 1) { add(e.key); return true; }
          }
          if (code >= 48 && code <= 57) { add(String.fromCharCode(code)); return true; }
          return false;
        },
        onBack: function () { finish(null); return true; }
      });
      paint();
    });
  };

  // =====================================================================
  // Barre d'aide couleurs
  // =====================================================================
  var hints = null;
  ui.colorHints = function (list) {
    if (!hints || hints.parentNode !== host()) {
      hints = el('div.hints');
      host().appendChild(hints);
    }
    hints.textContent = '';
    if (!list || !list.length) { hints.style.display = 'none'; return hints; }
    hints.style.display = '';
    list.forEach(function (h) {
      hints.appendChild(el('span.hint', {}, [el('i.dot.dot-' + h.color), el('span', { text: h.label })]));
    });
    return hints;
  };

  // =====================================================================
  // Vignettes + badges
  // =====================================================================
  var CHECK_SVG = '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  var HEART_SVG = '<svg viewBox="0 0 24 24" width="30" height="30"><path fill="#FF4081" d="M12 21s-8-5.2-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.8-8 11-8 11z"/></svg>';

  function hue(s) {
    var h = 0;
    s = String(s || '');
    for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 360;
    return h;
  }

  function fallbackCard(item) {
    var h = hue(item.name || item.title);
    return el('div.poster-fallback', {
      style: { background: 'linear-gradient(145deg,hsl(' + h + ',55%,38%),hsl(' + ((h + 40) % 360) + ',60%,22%))' }
    }, el('span', { text: item.name || item.title || '' }));
  }

  function applyBadges(card) {
    var item = card._item, o = card._opts || {};
    if (!item || item.kind === 'match' || item.kind === 'matchcard') return;
    var box = card.querySelector('.poster-img');
    if (!box) return;
    var old = box.querySelectorAll('.badge'), i;
    for (i = old.length - 1; i >= 0; i--) old[i].parentNode.removeChild(old[i]);

    var status = 'none', prog = null, w = null;
    if (item.kind === 'series') {
      var ss = o.seriesStatus;
      if (typeof ss === 'function') ss = ss(item);
      status = ss || 'none';
    } else if (item.kind !== 'live' && IPTV.watch && IPTV.watch.status) {
      status = IPTV.watch.status(item.id) || 'none';
    }
    if (status === 'progress') {
      prog = typeof o.progress === 'function' ? o.progress(item) : o.progress;
      if ((prog === undefined || prog === null) && item.kind !== 'series' && IPTV.watch && IPTV.watch.get) {
        w = IPTV.watch.get(item.id);
        if (w && w.dur > 0) prog = w.pos / w.dur;
      }
    }

    var rb = o.ribbon;
    if (rb === undefined && item.kind === 'series' && IPTV.newcontent && IPTV.newcontent.ribbon) rb = IPTV.newcontent.ribbon(item.id);
    card.classList.toggle('has-ribbon', !!rb);
    if (rb === 'season') box.appendChild(el('div.badge.badge-ribbon.season', { text: t('badge.newSeason') }));
    else if (rb === 'episode') box.appendChild(el('div.badge.badge-ribbon.episode', { text: t('badge.newEpisode') }));

    if (status === 'done') box.appendChild(el('div.badge.badge-done', { html: CHECK_SVG }));
    else if (status === 'progress') {
      box.appendChild(el('div.badge.badge-corner'));
      if (prog !== null && prog !== undefined && !isNaN(prog)) {
        var pct = Math.max(0, Math.min(1, prog)) * 100;
        box.appendChild(el('div.badge.badge-bar', {}, el('div.badge-fill', { style: { width: pct + '%' } })));
      }
    }

    if (IPTV.profiles && IPTV.profiles.isFav && IPTV.profiles.isFav(item.id)) {
      box.appendChild(el('div.badge.badge-fav', { html: HEART_SVG }));
    }
  }

  // Demande une affiche de secours ; remplace la carte `fb` si elle est encore dans le DOM.
  function requestArt(box, item, fb, badUrl) {
    IPTV.artwork.request(item, function (u) {
      if (u && fb.parentNode === box) setPosterImage(box, item, u, true, fb);
    }, badUrl || undefined);
  }

  // Affiche une image dans `box`. isRetry = l'URL vient d'artwork : en cas d'échec, simple carte de secours.
  // `old` = élément à remplacer (sinon ajout).
  function setPosterImage(box, item, url, isRetry, old) {
    var img = el('img', { src: url, alt: '', loading: 'lazy', decoding: 'async' });
    if (old) {
      img.style.opacity = '0';
      img.style.transition = 'opacity .3s';
      img.addEventListener('load', function () { img.style.opacity = '1'; });
    }
    img.addEventListener('error', function () {
      if (img.parentNode !== box) return;
      var fb = fallbackCard(item);
      box.replaceChild(fb, img);
      if (!isRetry && (item.kind === 'movie' || item.kind === 'series') && IPTV.artwork) requestArt(box, item, fb, url);
    });
    if (old && old.parentNode === box) box.replaceChild(img, old); else box.appendChild(img);
  }

  ui.poster = function (item, opts) {
    opts = opts || {};
    var size = opts.size || 'poster';
    var name = item.name || item.title || '';
    var card = el('div.poster.poster-' + size, { 'data-focus': '', 'data-item-id': item.id });
    var box = el('div.poster-img');
    var canArt = (item.kind === 'movie' || item.kind === 'series') && IPTV.artwork;
    if (item.logo) {
      setPosterImage(box, item, item.logo, false);
    } else {
      var cu = canArt ? IPTV.artwork.cached(item) : null;
      if (cu) setPosterImage(box, item, cu, true);
      else {
        var fb = fallbackCard(item);
        box.appendChild(fb);
        if (canArt) requestArt(box, item, fb, null);
      }
    }
    card.appendChild(box);
    if (opts.rank) { card.classList.add('ranked'); card.appendChild(el('div.poster-rank', { text: String(opts.rank) })); }
    card.appendChild(el('div.poster-title', { text: name }));
    card._item = item;
    card._opts = opts;
    applyBadges(card);
    return card;
  };

  ui.refreshBadges = function (root) {
    var list = (root || ui.root || document).querySelectorAll('[data-item-id]');
    for (var i = 0; i < list.length; i++) applyBadges(list[i]);
  };

  // =====================================================================
  // Rangée horizontale
  // =====================================================================
  var CHUNK = 30;

  ui.row = function (title, items, opts) {
    opts = opts || {};
    items = items || [];
    var rendered = 0;
    var track = el('div.row-track');
    var scroller = el('div.row-scroll', { 'data-scroll-x': '' }, track);
    var row = el('section.row', { 'data-row': '' }, [title ? el('h2.row-title', { text: title }) : null, scroller]);
    row._items = items;

    function more() {
      var end = Math.min(items.length, rendered + CHUNK);
      for (; rendered < end; rendered++) {
        var it = items[rendered];
        var po = {};
        var k;
        for (k in opts) if (Object.prototype.hasOwnProperty.call(opts, k)) po[k] = opts[k];
        if (opts.itemOpts) { var extra = opts.itemOpts(it) || {}; for (k in extra) po[k] = extra[k]; }
        track.appendChild(it.kind === 'match' || it.kind === 'matchcard' ? ui.matchTile(it, po) : ui.poster(it, po));
      }
    }
    more();

    track.addEventListener('click', function (e) {
      var c = e.target.closest ? e.target.closest('[data-item-id]') : null;
      if (c && opts.onSelect) opts.onSelect(c._item, c);
    });
    track.addEventListener('longok', function (e) {
      var c = e.target.closest ? e.target.closest('[data-item-id]') : null;
      if (c && opts.onLongOk) opts.onLongOk(c._item, c);
    });

    var seen = false;
    function onFocus(f) {
      if (!row.isConnected) { if (seen) IPTV.bus.off('nav:focus', onFocus); return; }
      seen = true;
      if (rendered >= items.length || !track.contains(f)) return;
      var idx = Array.prototype.indexOf.call(track.children, f);
      if (idx >= rendered - 6) more();
    }
    IPTV.bus.on('nav:focus', onFocus);

    row.ensureItem = function (id) {
      var idx = -1, i;
      for (i = 0; i < items.length; i++) if (items[i].id === id) { idx = i; break; }
      if (idx < 0) return false;
      while (rendered <= idx && rendered < items.length) more();
      return true;
    };

    row.update = function (newItems) {
      items = newItems || [];
      row._items = items;
      track.textContent = '';
      rendered = 0;
      more();
    };
    return row;
  };

  // =====================================================================
  // Menu latéral
  // =====================================================================
  var ICONS = {
    home: '<path d="M3 11l9-8 9 8v10a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
    live: '<rect x="2" y="6" width="20" height="14" rx="2"/><path d="M8 2l4 4 4-4"/>',
    movies: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M7 3v18M17 3v18M3 8h4M3 12h4M3 16h4M17 8h4M17 12h4M17 16h4"/>',
    series: '<rect x="3" y="8" width="18" height="13" rx="2"/><path d="M7 4h10M5 6h14"/>',
    guide: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 9h18M8 2v4M16 2v4M7 13h4M7 17h8"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-5-5"/>',
    favs: '<path d="M12 21s-8-5.2-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.8-8 11-8 11z"/>',
    settings: '<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>',
    playlist: '<path d="M3 6h13M3 12h13M3 18h8"/><path d="M17 15l4 3-4 3z"/>',
    profiles: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/>'
  };
  function icon(name) {
    return '<svg viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + (ICONS[name] || '') + '</svg>';
  }

  var MENU_ITEMS = [
    { id: 'home', key: 'menu.home', icon: 'home', screen: 'home' },
    { id: 'live', key: 'menu.live', icon: 'live', screen: 'live' },
    { id: 'movies', key: 'menu.movies', icon: 'movies', screen: 'movies' },
    { id: 'series', key: 'menu.series', icon: 'series', screen: 'series' },
    { id: 'guide', key: 'menu.guide', icon: 'guide', screen: 'guide' },
    { id: 'search', key: 'menu.search', icon: 'search', screen: 'search' },
    { id: 'favs', key: 'menu.favs', icon: 'favs', screen: 'favs' },
    { id: 'playlist', key: 'menu.playlist', icon: 'playlist', action: function () { ui.chooseSource(); } },
    { id: 'settings', key: 'menu.settings', icon: 'settings', screen: 'settings' },
    { id: 'profiles', key: 'menu.profiles', icon: 'profiles', screen: 'profiles' }
  ];

  function avatarSvg(id) {
    if (!IPTV.avatars || !IPTV.avatars.list) return '';
    var l = IPTV.avatars.list();
    for (var i = 0; i < l.length; i++) if (l[i].id === id) return l[i].svg;
    return l.length ? l[0].svg : '';
  }

  /* ---------- Playlists : une seule affichée, bascule entre les playlists enregistrées ---------- */
  ui.switchSource = function (id) {
    var C = IPTV.catalog, prev = C.activeId();
    if (!id || id === prev) return Promise.resolve(false);
    // Liens entre playlists (favoris, suivi) créés avec la playlist encore affichée, avant de la quitter
    try { IPTV.profiles.backfillFavKeys(); IPTV.watch.backfillKeys(); } catch (e) { console.warn('[playlist] liens', e); }
    C.setActive(id);
    var ld = ui.loading(t('source.loading'));
    return C.load({ force: true }).then(function () {
      ld.close();
      try { IPTV.epg.load({ force: true }); } catch (e) { /* EPG facultatif */ }
      ui.toast(t('source.switched', { name: (C.active() || {}).name || '' }), 4000);
      return true;
    }, function (e) {
      // Playlist injoignable : on revient à la précédente (toujours affichée)
      ld.close();
      C.setActive(prev);
      ui.toast(t('source.error', { msg: (e && e.message) || String(e) }), 7000);
      return false;
    });
  };

  ui.chooseSource = function () {
    // Profil Enfant : changer de playlist donne accès à tout son contenu → code parent
    var prof = IPTV.profiles.current();
    if (prof && prof.type === 'kid' && !ui._sourceOk) {
      return ui.requireParent().then(function (ok) {
        if (!ok) return;
        ui._sourceOk = true;
        try { return ui.chooseSource(); } finally { ui._sourceOk = false; }
      });
    }
    var C = IPTV.catalog, cur = C.activeId();
    var list = C.sources().map(function (s) {
      return { label: (s.id === cur ? '✓ ' : '') + s.name, sub: t(s.type === 'xtream' ? 'source.xtream' : 'source.m3u'), value: s.id };
    });
    return ui.popup({ title: t('source.choose'), list: list }).then(function (id) {
      if (id && id !== cur) return ui.switchSource(id).then(function (ok) { if (ok) ui.show('home', null, { replace: true }); });
    });
  };

  ui.menu = function (items, active) {
    var prof = IPTV.profiles && IPTV.profiles.current ? IPTV.profiles.current() : null;
    var kid = !!(prof && prof.type === 'kid');
    items = items || MENU_ITEMS;

    function go(it) {
      if (it.action) { it.action(); return; }
      var name = it.screen || it.id, params = it.params;
      if (it.id === 'favs' && !ui.screens.favs) { name = 'home'; params = { view: 'favs' }; }
      if (it.id === 'profiles') {
        // Quitter un profil Enfant exige le PIN parent
        if (kid) ui.requireParent().then(function (ok) { if (ok) IPTV.app.leaveProfile(); });
        else IPTV.app.leaveProfile();
        return;
      }
      if (it.id === active) return;
      if (it.id === 'settings' && kid) {
        ui.requireParent().then(function (ok) { if (ok) ui.show(name, params, { replace: true }); });
        return;
      }
      ui.show(name, params, { replace: true });
    }

    var head = el('div.menu-head', {}, [
      el('div.menu-avatar', { html: prof ? avatarSvg(prof.avatar) : '' }),
      el('div.menu-name.menu-label', { text: prof ? prof.name : '' })
    ]);
    var list = el('div.menu-list', { 'data-nav-column': '' });
    items.forEach(function (it) {
      if (kid && it.id === 'guide') return;
      // Bascule de playlist : seulement s'il y en a plusieurs, jamais pour un profil Enfant
      if (it.id === 'playlist' && (kid || !IPTV.catalog || IPTV.catalog.sources().length < 2)) return;
      var b = el('button.menu-item' + (it.id === active ? '.active' : ''), { 'data-focus': '', 'data-menu-id': it.id, type: 'button' }, [
        el('span.menu-icon', { html: icon(it.icon || it.id) }),
        el('span.menu-label', { text: it.label || t(it.key) })
      ]);
      b.addEventListener('click', function () { go(it); });
      if (it.id === active) b.setAttribute('data-autofocus-menu', '');
      list.appendChild(b);
    });
    // Logo en haut du menu, sur chaque page (docs/logo-mark.png ; absent hors ligne : masqué)
    var logoImg = el('img.menu-logo-img', { src: IPTV.app.remoteBase() + 'logo-mark.png', alt: '' });
    var logo = el('div.menu-logo', {}, [logoImg, el('span.menu-label.menu-logo-txt', { text: t('app.name') })]);
    logoImg.addEventListener('error', function () { logo.style.display = 'none'; });
    var menu = el('nav.menu', {}, [el('div.menu-bg'), logo, head, list]);

    var seen = false;
    function onFocus(f) {
      if (!menu.isConnected) { if (seen) IPTV.bus.off('nav:focus', onFocus); return; }
      seen = true;
      menu.classList.toggle('open', menu.contains(f));
    }
    IPTV.bus.on('nav:focus', onFocus);
    return menu;
  };

  // =====================================================================
  // Chargement bloquant
  // =====================================================================
  /* Mascotte (le téléviseur du logo, d'après shell/logo-src.html) en SVG pour animer ses parties :
   * antennes qui gigotent, yeux qui clignent, sourire. Cadre en dégradé arc-en-ciel sans filtre (rapide à dessiner). */
  var MASCOT_SVG = '<svg class="mascot-svg" viewBox="196 96 632 632" xmlns="http://www.w3.org/2000/svg">' +
    '<defs><linearGradient id="mRing" x1="0" y1="0" x2="1" y2="1">' +
      '<stop offset="0" stop-color="#6CCB5F"/><stop offset=".22" stop-color="#F7D046"/><stop offset=".45" stop-color="#F28A3C"/>' +
      '<stop offset=".65" stop-color="#EC5A6E"/><stop offset=".82" stop-color="#9A5BE0"/><stop offset="1" stop-color="#4C86F0"/></linearGradient>' +
    '<linearGradient id="mSmile" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#F7C948"/><stop offset=".55" stop-color="#F28A3C"/><stop offset="1" stop-color="#EA4F7C"/></linearGradient></defs>' +
    '<g class="m-ant m-ant-l"><line x1="496" y1="236" x2="434" y2="150" stroke="#F2A13F" stroke-width="18" stroke-linecap="round"/><circle cx="428" cy="140" r="26" fill="#EE6A4D"/></g>' +
    '<g class="m-ant m-ant-r"><line x1="528" y1="236" x2="604" y2="138" stroke="#58B4EA" stroke-width="18" stroke-linecap="round"/><circle cx="610" cy="128" r="26" fill="#58B4EA"/></g>' +
    '<ellipse cx="512" cy="240" rx="64" ry="34" fill="#F5B942"/>' +
    '<path d="M 392 640 L 470 640 L 404 712 Z" fill="#5B7BE8" stroke="#5B7BE8" stroke-width="16" stroke-linejoin="round"/>' +
    '<path d="M 554 640 L 632 640 L 620 712 Z" fill="#E8507E" stroke="#E8507E" stroke-width="16" stroke-linejoin="round"/>' +
    '<path fill="url(#mRing)" fill-rule="evenodd" d="M 360 236 H 664 A 136 136 0 0 1 800 372 V 520 A 136 136 0 0 1 664 656 H 360 A 136 136 0 0 1 224 520 V 372 A 136 136 0 0 1 360 236 Z M 384 304 H 640 A 86 86 0 0 1 726 390 V 502 A 86 86 0 0 1 640 588 H 384 A 86 86 0 0 1 298 502 V 390 A 86 86 0 0 1 384 304 Z"/>' +
    '<path fill="#262B34" d="M 384 304 H 640 A 86 86 0 0 1 726 390 V 502 A 86 86 0 0 1 640 588 H 384 A 86 86 0 0 1 298 502 V 390 A 86 86 0 0 1 384 304 Z"/>' +
    '<g class="m-eyes"><path d="M 392 432 Q 428 384 464 432" fill="none" stroke="#4FB2EC" stroke-width="24" stroke-linecap="round"/>' +
    '<path d="M 560 432 Q 596 384 632 432" fill="none" stroke="#F7C948" stroke-width="24" stroke-linecap="round"/></g>' +
    '<path class="m-smile" d="M 420 488 Q 512 572 604 488" fill="none" stroke="url(#mSmile)" stroke-width="26" stroke-linecap="round"/>' +
    '</svg>';

  // Attente animée : la mascotte rebondit (ombre au sol), texte avec points qui défilent
  ui.mascotWait = function (text) {
    return el('div.waiter', {}, [
      el('div.waiter-bot', {}, [el('div.waiter-jump', { html: MASCOT_SVG }), el('div.waiter-shadow')]),
      el('div.waiter-text', {}, [document.createTextNode(text || ''), el('span.waiter-dots', {}, [el('i', { text: '.' }), el('i', { text: '.' }), el('i', { text: '.' })])])
    ]);
  };

  ui.loading = function (text) {
    return openModal(el('div.popup.loading-popup', {}, [el('div.spinner'), el('div.popup-title', { text: text || '' })]), {
      onKey: function () { return true; },
      onBack: function () { return true; }
    });
  };

  // =====================================================================
  // Bande-annonce YouTube plein écran
  // =====================================================================
  ui.playTrailer = function (id) {
    id = String(id || '').replace(/[^A-Za-z0-9_-]/g, '');
    if (!id) { ui.toast(IPTV.i18n.t('trailer.none')); return null; }
    var wait = el('div.trailer-wait', { text: IPTV.i18n.t('trailer.loading') });
    var hint = el('div.trailer-hint', { text: IPTV.i18n.t('trailer.close') });
    // Sur la TV (origine file://, sans Referer) YouTube refuse l'intégration (erreur 153) : relais docs/trailer.html en https
    var base = IPTV.app.remoteBase();
    var frame = el('iframe', {
      src: /^https:/.test(base) ? base + 'trailer.html?v=' + id
        : 'https://www.youtube.com/embed/' + id + '?autoplay=1&rel=0&modestbranding=1&playsinline=1&controls=1',
      width: '1920', height: '1080', frameborder: '0', tabindex: '-1', allowfullscreen: '', allow: 'autoplay; encrypted-media; fullscreen'
    });
    var layerEl = el('div.trailer-layer', { tabindex: '-1' }, [wait, frame, hint]);
    host().appendChild(layerEl);
    var closed = false, loadTimer = null, hintTimer = null, guardTimer = null;
    function grab() {
      if (closed) return;
      try {
        var a = document.activeElement;
        if (a && a !== layerEl && (a === frame || !layerEl.contains(a) || a.tagName === 'IFRAME')) {
          if (a.blur) a.blur();
          layerEl.focus({ preventScroll: true });
        } else if (!a || a === document.body) layerEl.focus({ preventScroll: true });
      } catch (e) { /* ignore */ }
    }
    function onWinBlur() {
      setTimeout(function () {
        if (closed) return;
        try { window.focus(); layerEl.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
      }, 0);
    }
    window.addEventListener('blur', onWinBlur);
    guardTimer = setInterval(grab, 500);
    var layer = { root: layerEl, focusFirst: false, onKey: null };
    function close() {
      if (closed) return;
      closed = true;
      clearTimeout(loadTimer);
      clearTimeout(hintTimer);
      clearInterval(guardTimer);
      window.removeEventListener('blur', onWinBlur);
      try { frame.src = 'about:blank'; } catch (e) { /* ignore */ }
      if (frame.parentNode) frame.parentNode.removeChild(frame);
      nav.remove(layer);
      if (layerEl.parentNode) layerEl.parentNode.removeChild(layerEl);
    }
    layer.onKey = function (code) {
      if (code === nav.KEYS.BACK) close();
      return true;
    };
    layer.onBack = function () { close(); return true; };
    frame.addEventListener('load', function () { clearTimeout(loadTimer); wait.style.display = 'none'; });
    loadTimer = setTimeout(function () {
      if (closed) return;
      ui.toast(IPTV.i18n.t('trailer.none'));
      close();
    }, 15000);
    hintTimer = setTimeout(function () { hint.style.opacity = '0'; }, 4000);
    nav.push(layer);
    try { layerEl.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
    return { close: close };
  };

  // Le lecteur (AVPlay) est un plan sous la page : html/body/#app doivent être transparents pendant la lecture.
  try {
    new MutationObserver(function () {
      document.documentElement.classList.toggle('playing', document.body.classList.contains('playing'));
    }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  } catch (e) { /* ignore */ }

  // =====================================================================
  // Aides communes aux écrans
  // =====================================================================
  ui.button = button;

  // Rafraîchissement forcé du catalogue + EPG ; btn = bouton à libeller pendant l'opération
  // (opts.label = libellé normal, opts.onDone = rappel après succès)
  var refreshing = false;
  ui.refreshPlaylist = function (btn, opts) {
    opts = opts || {};
    if (refreshing) return Promise.resolve(false);
    refreshing = true;
    var labelEl = btn && (btn.querySelector('.hr-label') || btn);
    var normal = opts.label || (labelEl ? labelEl.textContent : '');
    if (btn) btn.classList.add('busy');
    if (labelEl) labelEl.textContent = IPTV.i18n.t('settings.refreshing');
    function restore() {
      refreshing = false;
      if (btn) btn.classList.remove('busy');
      if (labelEl) labelEl.textContent = normal;
    }
    return IPTV.catalog.load({ force: true }).then(function () { return IPTV.epg.load({ force: true }); }).then(function () {
      restore();
      ui.toast(IPTV.i18n.t('settings.refreshDone'));
      if (opts.onDone) opts.onDone();
      return true;
    }, function (e) {
      restore();
      ui.toast(IPTV.i18n.t('source.error', { msg: (e && e.message) || String(e) }), 6000);
      return false;
    });
  };
  var epIds = {};

  ui.epCode = function (ep) { return 'S' + IPTV.util.pad(ep.season || 0) + 'E' + IPTV.util.pad(ep.episode || 0); };

  ui.seriesInfo = function (id) {
    return IPTV.catalog.seriesInfo(id).then(function (info) {
      var ids = [];
      (info.seasons || []).forEach(function (s) { s.episodes.forEach(function (e) { ids.push(e.id); }); });
      epIds[id] = ids;
      return info;
    });
  };
  ui.seriesStatus = function (item) { return IPTV.watch.seriesStatus(item.id, epIds[item.id]); };

  ui.flatEpisodes = function (info) {
    var out = [];
    (info.seasons || []).slice().sort(function (a, b) { return a.num - b.num; }).forEach(function (s) {
      s.episodes.slice().sort(function (a, b) { return a.episode - b.episode; }).forEach(function (e) { out.push(e); });
    });
    return out;
  };

  // Épisode à lancer : le plus récemment en cours, sinon le premier non vu, sinon le premier
  ui.nextEpisode = function (flat) {
    var best = null, bu = 0, i, w;
    for (i = 0; i < flat.length; i++) {
      if (IPTV.watch.status(flat[i].id) === 'progress') {
        w = IPTV.watch.get(flat[i].id);
        if (w && (w.updated || 0) >= bu) { bu = w.updated || 0; best = flat[i]; }
      }
    }
    if (best) return best;
    for (i = 0; i < flat.length; i++) if (IPTV.watch.status(flat[i].id) !== 'done') return flat[i];
    return flat[0] || null;
  };

  ui.playSeries = function (seriesId, o) {
    o = o || {};
    return ui.seriesInfo(seriesId).then(function (info) {
      var flat = ui.flatEpisodes(info), s = IPTV.catalog.byId(seriesId), ep = null, i;
      if (o.episodeId) { for (i = 0; i < flat.length; i++) if (flat[i].id === o.episodeId) ep = flat[i]; }
      if (!ep && o.season !== undefined && o.season !== null) { for (i = 0; i < flat.length; i++) if (flat[i].season === o.season) { ep = flat[i]; break; } }
      if (!ep) ep = ui.nextEpisode(flat);
      if (!ep) { ui.toast(t('error.generic')); return; }
      var po = { list: flat, seriesName: s ? s.name : '' };
      if (o.resume !== undefined) po.resume = o.resume;
      IPTV.player.play(ep, po);
    }, function () { ui.toast(t('error.generic')); });
  };

  ui.playItem = function (item, o) {
    o = o || {};
    var e = item._entry;
    if (e) {
      if (e.seriesId) return ui.playSeries(e.seriesId, { episodeId: e.itemId });
      var m = IPTV.catalog.byId(e.itemId);
      if (m) IPTV.player.play(m, {});
      return Promise.resolve();
    }
    if (item.kind === 'series') return ui.playSeries(item.id, {});
    IPTV.player.play(item, item.kind === 'live' && o.list ? { list: o.list } : {});
    return Promise.resolve();
  };

  ui.openItem = function (item, o) {
    if (item.kind === 'live') ui.playItem(item, o);
    else ui.show('detail', { id: item.id });
  };

  ui.isSeen = function (item) {
    if (item.kind === 'series') return ui.seriesStatus(item) === 'done';
    return IPTV.watch.status(item.id) === 'done';
  };

  ui.setSeen = function (item, done) {
    if (item.kind === 'series') {
      return ui.seriesInfo(item.id).then(function (info) { IPTV.watch.markMany(ui.flatEpisodes(info), done); });
    }
    var meta = null;
    if (done) {
      meta = item.kind === 'episode'
        ? { kind: 'episode', seriesId: item.seriesId, season: item.season, episode: item.episode, name: item.name }
        : { kind: 'movie', name: item.name };
    }
    IPTV.watch.mark(item.id, done, meta);
    return Promise.resolve();
  };

  ui.toggleFav = function (item) {
    var on = IPTV.profiles.toggleFav(item.id);
    ui.toast(t(on ? 'toast.favAdded' : 'toast.favRemoved', { name: item.name }));
    return on;
  };

  // Appui long OK sur une affiche : bascule le favori, toast, badges à jour
  ui.toggleFavorite = function (item, root) {
    if (!item || item._prog) return null;
    var on = ui.toggleFav(item);
    ui.refreshBadges(root || ui.root || document);
    return on;
  };

  // Menu contextuel (appui long OK). o.list = liste de chaînes pour le zapping
  ui.itemMenu = function (item, o) {
    o = o || {};
    var live = item.kind === 'live';
    var seen = !live && ui.isSeen(item);
    var list = [
      { label: t('btn.play'), value: 'play' },
      { label: t(IPTV.profiles.isFav(item.id) ? 'btn.unfav' : 'btn.fav'), value: 'fav' }
    ];
    if (!live) {
      list.push({ label: t(seen ? 'btn.markUnseen' : 'btn.markSeen'), value: 'seen' });
      list.push({ label: t('btn.details'), value: 'detail' });
    }
    return ui.popup({ title: item.name, list: list }).then(function (v) {
      if (v === 'play') ui.playItem(item, o);
      else if (v === 'fav') ui.toggleFav(item);
      else if (v === 'seen') ui.setSeen(item, !seen);
      else if (v === 'detail') ui.show('detail', { id: item._entry && item._entry.seriesId ? item._entry.seriesId : item.id });
      return v;
    });
  };

  // ---------- Catégories : masquage / ordre (settings.hiddenCats / settings.catOrder) ----------
  function settingsGet() { return IPTV.store.get('settings', {}) || {}; }
  ui.catHidden = function (kind) { var s = settingsGet(); return (s.hiddenCats && s.hiddenCats[kind]) || []; };
  ui.catOrdered = function (kind) {
    var order = (settingsGet().catOrder || {})[kind] || [];
    return IPTV.catalog.allCategories(kind).slice().sort(function (a, b) {
      var ia = order.indexOf(a.id), ib = order.indexOf(b.id);
      if (ia < 0) ia = 1e6;
      if (ib < 0) ib = 1e6;
      return ia - ib;
    });
  };
  ui.catSetHidden = function (kind, id, hide) {
    var s = settingsGet(); s.hiddenCats = s.hiddenCats || {};
    var l = (s.hiddenCats[kind] || []).filter(function (x) { return x !== id; });
    if (hide) l.push(id);
    s.hiddenCats[kind] = l;
    IPTV.store.set('settings', s);
  };
  // Masque/affiche plusieurs catégories en une seule écriture de stockage
  ui.catSetHiddenMany = function (kind, ids, hide) {
    var s = settingsGet(); s.hiddenCats = s.hiddenCats || {};
    var l = (s.hiddenCats[kind] || []).filter(function (x) { return ids.indexOf(x) < 0; });
    if (hide) l = l.concat(ids);
    s.hiddenCats[kind] = l;
    IPTV.store.set('settings', s);
  };
  ui.catMove = function (kind, id, delta) {
    var ids = ui.catOrdered(kind).map(function (c) { return c.id; });
    var i = ids.indexOf(id), j = i + delta;
    if (i < 0 || j < 0 || j >= ids.length) return false;
    ids.splice(i, 1); ids.splice(j, 0, id);
    var s = settingsGet(); s.catOrder = s.catOrder || {};
    s.catOrder[kind] = ids;
    IPTV.store.set('settings', s);
    return true;
  };

})(window.IPTV);
