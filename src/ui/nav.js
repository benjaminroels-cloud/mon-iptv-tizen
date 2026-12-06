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

  /* Défilement fluide (rangées, grilles) : courbe douce de 220 ms. Un nouveau déplacement termine d'abord le précédent
   * (touche maintenue : pas de retard). Seule la position change pendant l'animation. */
  var SMOOTH_MS = 220;
  function finishScroll(box, prop) {
    var a = box['_sa' + prop];
    if (!a) return;
    cancelAnimationFrame(a.raf);
    box[prop] = a.to;
    box['_sa' + prop] = null;
  }
  function smoothScroll(box, prop, delta) {
    var from = box[prop];
    var max = prop === 'scrollLeft' ? box.scrollWidth - box.clientWidth : box.scrollHeight - box.clientHeight;
    var to = Math.max(0, Math.min(max, from + delta));
    if (Math.abs(to - from) < 2 || !window.requestAnimationFrame) { box[prop] = to; return; }
    var t0 = 0, a = { to: to, raf: 0 };
    box['_sa' + prop] = a;
    function step(now) {
      if (!t0) t0 = now;
      var p = Math.min(1, (now - t0) / SMOOTH_MS), e = 1 - Math.pow(1 - p, 3);
      box[prop] = from + (to - from) * e;
      if (p < 1) a.raf = requestAnimationFrame(step); else box['_sa' + prop] = null;
    }
    a.raf = requestAnimationFrame(step);
  }

  function scrollAxis(box, el, horiz) {
    finishScroll(box, horiz ? 'scrollLeft' : 'scrollTop'); // mesures sur la position finale du déplacement en cours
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
    smoothScroll(box, horiz ? 'scrollLeft' : 'scrollTop', delta);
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

  function move(dir) {
    var layer = nav.top();
    var root = layer ? layer.root : document.body;
    var cands = focusables(root);
    if (!cands.length) return;
    if (!current || cands.indexOf(current) < 0) { nav.focusFirst(root); return; }
    // Colonne de navigation (ex. menu latéral) : haut/bas restent dans la colonne
    var col = current.closest('[data-nav-column]');
    if (col) {
      if (dir === 'up' || dir === 'down') {
        var inCol = cands.filter(function (x) { return col.contains(x); });
        inCol.sort(function (a, b) { return a.getBoundingClientRect().top - b.getBoundingClientRect().top; });
        var ci = inCol.indexOf(current), nx = inCol[ci + (dir === 'down' ? 1 : -1)];
        if (nx) nav.focus(nx); // en butée : rien
        return;
      }
      if (dir === 'right' && layer && layer._lastContent && layer._lastContent !== current &&
          cands.indexOf(layer._lastContent) >= 0 && !col.contains(layer._lastContent)) {
        nav.focus(layer._lastContent);
        return;
      }
    }
    // Hors menu : on n'entre dans une colonne (menu latéral) que par Gauche
    if (!col && dir !== 'left') {
      cands = cands.filter(function (x) { return !x.closest('[data-nav-column]'); });
      if (!cands.length) return;
    }
    var c = current.getBoundingClientRect();
    var best = null, bestD = Infinity, i, d;
    for (i = 0; i < cands.length; i++) {
      if (cands[i] === current) continue;
      d = score(dir, c, cands[i].getBoundingClientRect());
      if (d < bestD) { bestD = d; best = cands[i]; }
    }
    if (!best) return;
    if (dir === 'up' || dir === 'down') {
      var br = best.closest('[data-row]'), cr = current.closest('[data-row]');
      if (br && br !== cr && br._navLast && br._navLast !== best && cands.indexOf(br._navLast) >= 0) best = br._navLast;
    }
    nav.focus(best);
  }
  nav.move = move;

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
    if (DIRS[code]) { e.preventDefault(); move(DIRS[code]); return; }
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
