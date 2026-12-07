(function (IPTV) {
  'use strict';

  var KEYS = {
    LEFT: 37, UP: 38, RIGHT: 39, DOWN: 40, ENTER: 13, BACK: 10009, ESC: 27, BACKSPACE: 8,
    RED: 403, GREEN: 404, YELLOW: 405, BLUE: 406, CH_UP: 427, CH_DOWN: 428,
    PLAY: 415, PAUSE: 19, PLAYPAUSE: 10252, STOP: 413, FF: 417, RW: 412, INFO: 457, PRECH: 10190,
    N0: 48, N1: 49, N2: 50, N3: 51, N4: 52, N5: 53, N6: 54, N7: 55, N8: 56, N9: 57
  };

  var TIZEN_KEYS = ['PreviousChannel', 'ColorF0Red', 'ColorF1Green', 'ColorF2Yellow', 'ColorF3Blue', 'ChannelUp', 'ChannelDown',
    '0', '1', '2', '3', '4', '5', '6', '7', '8', '9',
    'MediaPlay', 'MediaPause', 'MediaPlayPause', 'MediaStop', 'MediaFastForward', 'MediaRewind', 'Info'];

  var DIRS = {};
  DIRS[KEYS.LEFT] = 'left'; DIRS[KEYS.UP] = 'up'; DIRS[KEYS.RIGHT] = 'right'; DIRS[KEYS.DOWN] = 'down';

  var MARGIN = 80;          // marge de visibilité au défilement (px)
  var LONG_MS = 800;        // appui long OK

  var nav = { KEYS: KEYS, longPress: { ms: LONG_MS } };
  var stack = [];
  var current = null;
  var enterState = null;
  var installed = false;

  // ---------- utilitaires ----------
  function isText(t) {
    if (!t || !t.tagName) return false;
    if (t.tagName === 'TEXTAREA') return true;
    if (t.tagName !== 'INPUT') return false;
    var ty = (t.type || 'text').toLowerCase();
    return ty !== 'button' && ty !== 'checkbox' && ty !== 'radio' && ty !== 'submit';
  }

  function visible(el) {
    if (!el || !el.isConnected) return false;
    if (el.getClientRects().length === 0) return false;
    var cs = window.getComputedStyle(el);
    return cs.visibility !== 'hidden';
  }

  function focusables(root) {
    var list = root.querySelectorAll('[data-focus]');
    var out = [];
    for (var i = 0; i < list.length; i++) if (visible(list[i])) out.push(list[i]);
    return out;
  }

  function normCode(e) {
    var c = e.keyCode;
    if (c >= 96 && c <= 105) return c - 48;            // pavé numérique PC
    if (c >= 112 && c <= 115) return KEYS.RED + (c - 112); // F1-F4
    if (c === 33) return KEYS.CH_UP;
    if (c === 34) return KEYS.CH_DOWN;
    if (c === 27 || c === 8) return KEYS.BACK;
    if (c === 73) return KEYS.INFO;                    // i
    return c;
  }

  // ---------- pile de couches ----------
  nav.top = function () { return stack.length ? stack[stack.length - 1] : null; };
  nav.current = function () { return current; };
  nav.depth = function () { return stack.length; };

  nav.push = function (layer) {
    layer._prev = current;
    stack.push(layer);
    if (layer.focusFirst) nav.focusFirst(layer.root);
    return layer;
  };

  nav.remove = function (layer, noRestore) {
    var idx = stack.indexOf(layer);
    if (idx < 0) return;
    var wasTop = idx === stack.length - 1;
    stack.splice(idx, 1);
    if (!wasTop || noRestore) return;
    var top = nav.top();
    var prev = layer._prev;
    if (prev && prev.isConnected && visible(prev) && (!top || top.root.contains(prev))) nav.focus(prev);
    else if (top) nav.focusFirst(top.root);
  };

  nav.pop = function (noRestore) {
    var l = nav.top();
    if (l) nav.remove(l, noRestore);
    return l;
  };

  // ---------- focus ----------
  nav.focusFirst = function (root) {
    root = root || (nav.top() && nav.top().root) || document.body;
    var list = focusables(root), i, pick = null;
    for (i = 0; i < list.length; i++) if (list[i].hasAttribute('data-autofocus')) { pick = list[i]; break; }
    if (!pick) pick = list[0];
    if (pick) nav.focus(pick);
    return pick;
  };

  function scrollAxis(box, el, horiz) {
    var b = box.getBoundingClientRect();
    var target = el;
    if (!horiz) {
      var row = el.closest('[data-row]');
      if (row && box.contains(row)) {
        var rr = row.getBoundingClientRect();
        if (rr.height <= b.height - 2 * MARGIN) target = row; // garde le titre de rangée visible
      }
    }
    var r = target.getBoundingClientRect();
    var lo = horiz ? b.left : b.top, hi = horiz ? b.right : b.bottom;
    var s = horiz ? r.left : r.top, e = horiz ? r.right : r.bottom;
    var delta = 0;
    if (e > hi - MARGIN) delta = e - (hi - MARGIN);
    if (s - delta < lo + MARGIN) delta = s - (lo + MARGIN);
    if (!delta) return;
    if (horiz) box.scrollLeft += delta; else box.scrollTop += delta;
  }

  function ensureVisible(el) {
    var sx = el.closest('[data-scroll-x]');
    if (sx) scrollAxis(sx, el, true);
    var sy = el.closest('[data-scroll-y]');
    if (sy) scrollAxis(sy, el, false);
  }
  nav.scrollIntoView = ensureVisible;

  nav.focus = function (el) {
    if (!el) return;
    if (current && current !== el) current.classList.remove('focused');
    current = el;
    el.classList.add('focused');
    var row = el.closest('[data-row]');
    if (row) row._navLast = el;
    var top = nav.top();
    if (top && top.root && top.root.contains(el) && !el.closest('[data-nav-column]')) top._lastContent = el;
    if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
      try { el.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
    } else if (document.activeElement && isText(document.activeElement)) {
      document.activeElement.blur();
    }
    ensureVisible(el);
    IPTV.bus.emit('nav:focus', el);
  };

  // ---------- déplacement spatial ----------
  function score(dir, c, r) {
    var cx = (c.left + c.right) / 2, cy = (c.top + c.bottom) / 2;
    var rx = (r.left + r.right) / 2, ry = (r.top + r.bottom) / 2;
    var main, perp, centerPerp;
    if (dir === 'right') {
      if (rx <= cx + 1) return Infinity;
      main = Math.max(0, r.left - c.right);
      perp = Math.max(0, r.top - c.bottom, c.top - r.bottom); centerPerp = Math.abs(ry - cy);
    } else if (dir === 'left') {
      if (rx >= cx - 1) return Infinity;
      main = Math.max(0, c.left - r.right);
      perp = Math.max(0, r.top - c.bottom, c.top - r.bottom); centerPerp = Math.abs(ry - cy);
    } else if (dir === 'down') {
      if (ry <= cy + 1) return Infinity;
      main = Math.max(0, r.top - c.bottom);
      perp = Math.max(0, r.left - c.right, c.left - r.right); centerPerp = Math.abs(rx - cx);
    } else {
      if (ry >= cy - 1) return Infinity;
      main = Math.max(0, c.top - r.bottom);
      perp = Math.max(0, r.left - c.right, c.left - r.right); centerPerp = Math.abs(rx - cx);
    }
    return main + 2 * perp + 0.05 * centerPerp;
  }

  // Le style calculé (visibility) coûte cher sur TV : on ne le lit que pour les éléments retenus, pas pour tout l'écran
  function shown(el) { return window.getComputedStyle(el).visibility !== 'hidden'; }

  function move(dir) {
    var layer = nav.top();
    var root = layer ? layer.root : document.body;
    if (!current || !root.contains(current) || !visible(current)) { nav.focusFirst(root); return; }
    // Colonne de navigation (ex. menu latéral) : haut/bas restent dans la colonne
    var col = current.closest('[data-nav-column]');
    if (col) {
      if (dir === 'up' || dir === 'down') {
        var inCol = focusables(col);
        inCol.sort(function (a, b) { return a.getBoundingClientRect().top - b.getBoundingClientRect().top; });
        var ci = inCol.indexOf(current), nx = inCol[ci + (dir === 'down' ? 1 : -1)];
        if (nx) nav.focus(nx); // en butée : rien
        return;
      }
      var lc = layer && layer._lastContent;
      if (dir === 'right' && lc && lc !== current && root.contains(lc) && !col.contains(lc) && visible(lc)) {
        nav.focus(lc);
        return;
      }
    }
    // Rangée horizontale : voisin direct dans la rangée, sans mesurer tout l'écran
    if (!col && (dir === 'left' || dir === 'right') && current.parentNode && current.parentNode.closest('[data-scroll-x]')) {
      var sib = current;
      do { sib = dir === 'right' ? sib.nextElementSibling : sib.previousElementSibling; } while (sib && !sib.hasAttribute('data-focus'));
      if (sib && visible(sib)) { nav.focus(sib); return; }
    }
    // Haut/bas entre rangées empilées : seule la rangée voisine est mesurée (l'accueil compte des centaines d'affiches)
    var scope = root, row = !col && (dir === 'up' || dir === 'down') ? current.closest('[data-row]') : null;
    if (row && root.contains(row)) {
      var nr = row;
      do { nr = dir === 'down' ? nr.nextElementSibling : nr.previousElementSibling; } while (nr && !nr.hasAttribute('data-row'));
      if (nr && nr.querySelector('[data-focus]') && nr.getClientRects().length) scope = nr;
    }
    var all = scope.querySelectorAll('[data-focus]');
    var c = current.getBoundingClientRect();
    var ranked = [], i, x, r, d;
    for (i = 0; i < all.length; i++) {
      x = all[i];
      if (x === current) continue;
      // Hors menu : on n'entre dans une colonne (menu latéral) que par Gauche
      if (!col && dir !== 'left' && x.closest('[data-nav-column]')) continue;
      r = x.getBoundingClientRect();
      if (!r.width && !r.height) continue; // non affiché
      d = score(dir, c, r);
      if (d < Infinity) ranked.push({ el: x, d: d });
    }
    ranked.sort(function (a, b) { return a.d - b.d; });
    var best = null;
    for (i = 0; i < ranked.length && !best; i++) if (shown(ranked[i].el)) best = ranked[i].el;
    if (!best) return;
    if (dir === 'up' || dir === 'down') {
      var br = best.closest('[data-row]'), cr = current.closest('[data-row]');
      if (br && br !== cr && br._navLast && br._navLast !== best && br._navLast.isConnected && root.contains(br._navLast) && visible(br._navLast)) best = br._navLast;
    }
    nav.focus(best);
  }
  nav.move = move;

  /* ---------- diagnostic de fluidité (Paramètres → Mise à jour) ----------
   * Pour chaque flèche : attente (touche en file car la TV était occupée), calcul (déplacement + focus),
   * total jusqu'à l'image affichée (deux requestAnimationFrame). Médiane et maximum des 30 derniers appuis.
   */
  var perf = { on: false, list: [], box: null };
  function med(a) { var s = a.slice().sort(function (x, y) { return x - y; }); return s.length ? s[s.length >> 1] : 0; }
  function perfShow() {
    if (!perf.box) {
      perf.box = document.createElement('div');
      perf.box.style.cssText = 'position:fixed;right:24px;bottom:24px;z-index:9999;padding:12px 18px;border-radius:12px;' +
        'background:rgba(0,0,0,.85);color:#fff;font:24px/1.35 monospace;white-space:pre;pointer-events:none';
      document.body.appendChild(perf.box);
    }
    var L = perf.list, last = L[L.length - 1];
    function col(k) { return L.map(function (x) { return x[k]; }); }
    perf.box.textContent = !last ? 'Diagnostic : appuyez sur les flèches' :
      'Dernier : ' + last.tot + ' ms (attente ' + last.wait + ', calcul ' + last.js + ')\n' +
      'Médiane : ' + med(col('tot')) + ' ms · max ' + Math.max.apply(null, col('tot')) + ' ms\n' +
      'Calcul médian : ' + med(col('js')) + ' ms · attente médiane : ' + med(col('wait')) + ' ms\n' +
      'Appuis : ' + L.length + ' · éléments : ' + document.querySelectorAll('[data-focus]').length;
  }
  function timedMove(dir, e) {
    var t0 = performance.now();
    var ts = e && e.timeStamp > 0 && e.timeStamp <= t0 ? e.timeStamp : t0;
    move(dir);
    var t1 = performance.now();
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        perf.list.push({ wait: Math.round(t0 - ts), js: Math.round(t1 - t0), tot: Math.round(performance.now() - ts) });
        if (perf.list.length > 30) perf.list.shift();
        perfShow();
      });
    });
  }
  nav.perf = function (on) {
    if (on === undefined) return perf.on;
    perf.on = !!on; perf.list = [];
    if (perf.on) perfShow();
    else if (perf.box) { perf.box.parentNode.removeChild(perf.box); perf.box = null; }
    return perf.on;
  };

  // ---------- touches ----------
  function openKeyboard(inp) {
    if (!IPTV.ui || !IPTV.ui.keyboard) return;
    IPTV.ui.keyboard(inp.value || '', { title: inp.getAttribute('placeholder') || '', secret: inp.type === 'password' })
      .then(function (v) {
        if (v === null || v === undefined) return;
        inp.value = v;
        inp.dispatchEvent(new Event('input', { bubbles: true }));
        inp.dispatchEvent(new Event('change', { bubbles: true }));
      });
  }

  function activate(el) {
    if (isText(el)) openKeyboard(el); else el.click();
  }

  function ensureFocus() {
    var layer = nav.top();
    var root = layer ? layer.root : document.body;
    if (!current || !visible(current) || !root.contains(current)) nav.focusFirst(root);
    return current;
  }

  function doBack(layer) {
    if (layer && layer.onBack && layer.onBack() === true) return;
    if (IPTV.ui && IPTV.ui.back) IPTV.ui.back();
  }

  function clearEnter() {
    if (enterState && enterState.timer) clearTimeout(enterState.timer);
    enterState = null;
  }

  function fireLong(st) {
    st.fired = true;
    st.el.dispatchEvent(new CustomEvent('longok', { bubbles: true }));
  }

  function onEnterDown(e, layer) {
    e.preventDefault();
    if (layer && layer.onKey && layer.onKey(KEYS.ENTER, e) === true) { clearEnter(); return; }
    var now = Date.now();
    if (enterState && !e.repeat && now - enterState.last > 800) clearEnter(); // keyup perdu
    if (!enterState) {
      var st = { el: ensureFocus(), t: now, last: now, fired: false, timer: null };
      // La télécommande Samsung n'envoie souvent pas de keydown répété : minuterie dédiée
      st.timer = setTimeout(function () {
        st.timer = null;
        if (enterState === st && !st.fired && st.el && st.el.isConnected) fireLong(st);
      }, LONG_MS);
      enterState = st;
      return;
    }
    enterState.last = now;
    if (!enterState.fired && now - enterState.t >= LONG_MS && enterState.el) fireLong(enterState);
  }

  function onKeyDown(e) {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    var k = e.key;
    if (isText(e.target) && ((k && k.length === 1) || e.keyCode === 8 || e.keyCode === 46)) return; // saisie native
    var code = normCode(e);
    var layer = nav.top();
    if (code === KEYS.ENTER) { onEnterDown(e, layer); return; }
    if (layer && layer.onKey && layer.onKey(code, e) === true) { e.preventDefault(); return; }
    if (DIRS[code]) { e.preventDefault(); if (perf.on) timedMove(DIRS[code], e); else move(DIRS[code]); return; }
    if (code === KEYS.BACK) { e.preventDefault(); doBack(layer); }
  }

  function onKeyUp(e) {
    if (e.keyCode !== KEYS.ENTER) return;
    var top = nav.top();
    if (top && top.onKeyUp && top.onKeyUp(KEYS.ENTER, e) === true) { clearEnter(); e.preventDefault(); return; }
    var s = enterState;
    clearEnter();
    if (!s) return;
    e.preventDefault();
    if (s.fired) return;
    if (!s.el || !s.el.isConnected) return;
    if (Date.now() - s.t >= LONG_MS) fireLong(s); // sécurité : minuterie en retard
    else activate(s.el);
  }

  nav.register = function () {
    var tz = window.tizen;
    if (tz && tz.tvinputdevice) {
      TIZEN_KEYS.forEach(function (n) {
        try { tz.tvinputdevice.registerKey(n); } catch (e) { /* touche non supportée */ }
      });
    }
    if (!installed) {
      installed = true;
      document.addEventListener('keydown', onKeyDown);
      document.addEventListener('keyup', onKeyUp);
    }
  };

  IPTV.nav = nav;
})(window.IPTV);
