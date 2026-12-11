(function (IPTV) {
  'use strict';
  /*
   * Mode Noël (module saisonnier isolé : seasonal/christmas.js + .css).
   * Pour le retirer : enlever ces deux fichiers du manifest.json et l'appel IPTV.xmas.init() de app.js.
   * Actif du 1er au 31 décembre (heure locale) en « Auto » ; « Toujours » / « Désactivé » par profil.
   * Animations (par profil) : full = tout ; reduced = fondus seulement ; off = éléments fixes.
   * Seuls transform et opacity sont animés ; la neige tient dans un seul canvas.
   */
  var XMAS = {};
  var MODES = ['auto', 'on', 'off'], LEVELS = ['full', 'reduced', 'off'];

  /* ---------- logique pure (testée) ---------- */
  XMAS.isActive = function (date, mode) {
    if (mode === 'on') return true;
    if (mode === 'off') return false;
    return date.getMonth() === 11;
  };
  // Jours restants avant le 25 décembre (0 les 24-25 et après : voir message)
  XMAS.daysLeft = function (date) {
    var y = date.getFullYear(), now = Date.UTC(y, date.getMonth(), date.getDate());
    var xmas = Date.UTC(y, 11, 25);
    if (now > Date.UTC(y, 11, 31)) xmas = Date.UTC(y + 1, 11, 25);
    return Math.round((xmas - now) / 86400000);
  };
  XMAS.countdown = function (date) {
    var m = date.getMonth(), d = date.getDate();
    if (m === 11 && (d === 24 || d === 25)) return { key: 'xmas.merry' };
    if (m === 11 && d >= 26) return { key: 'xmas.holidays' };
    var n = XMAS.daysLeft(date);
    return { key: n === 1 ? 'xmas.countOne' : 'xmas.count', n: n };
  };

  /* ---------- réglages par profil ---------- */
  function profileValue(name, def) {
    var P = IPTV.profiles, id = P.currentId() || IPTV.store.get('lastProfile', null);
    return id ? IPTV.store.get('p.' + id + '.' + name, def) : def;
  }
  XMAS.mode = function () { var v = profileValue('xmas', 'auto'); return MODES.indexOf(v) < 0 ? 'auto' : v; };
  XMAS.anim = function () { var v = profileValue('anim', 'full'); return LEVELS.indexOf(v) < 0 ? 'full' : v; };
  XMAS.setMode = function (v) { IPTV.profiles.setData('xmas', v); XMAS.refresh(); };
  XMAS.setAnim = function (v) { IPTV.profiles.setData('anim', v); XMAS.refresh(); };
  XMAS.active = function () { return XMAS.isActive(new Date(), XMAS.mode()); };

  /* ---------- ressources vectorielles ---------- */
  var HAT = '<svg viewBox="0 0 120 96" xmlns="http://www.w3.org/2000/svg">' +
    '<path d="M16 74C18 40 40 10 66 8c22-2 34 14 40 38-10-10-20-12-26-8 8 10 14 24 16 36z" fill="#d6212a"/>' +
    '<path d="M16 74C24 52 40 36 58 28" stroke="#ff5a5f" stroke-width="5" fill="none" stroke-linecap="round" opacity=".7"/>' +
    '<rect x="8" y="68" width="96" height="22" rx="11" fill="#fff"/></svg>';
  var POM = '<svg viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg"><circle cx="16" cy="16" r="13" fill="#fff"/><circle cx="11" cy="11" r="5" fill="#eef3ff"/></svg>';
  var FLAKE = '<svg viewBox="-12 -12 24 24" xmlns="http://www.w3.org/2000/svg"><g stroke="#e8f6ff" stroke-width="2.4" stroke-linecap="round">' +
    '<path d="M0-10V10M-8.7-5L8.7 5M-8.7 5L8.7-5M-3-8l3 3 3-3M-3 8l3-3 3 3"/></g></svg>';
  var BELL = '<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path d="M12 3a6 6 0 00-6 6v5l-2 3h16l-2-3V9a6 6 0 00-6-6z" fill="#f7c948" stroke="#b9860b"/><circle cx="12" cy="20" r="2.4" fill="#b9860b"/></svg>';
  var STAR = '<svg viewBox="0 0 220 40" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="xg" x1="0" x2="1"><stop offset="0" stop-color="#ffd76a" stop-opacity="0"/><stop offset="1" stop-color="#ffd76a"/></linearGradient></defs>' +
    '<path d="M0 20H190" stroke="url(#xg)" stroke-width="4"/><path d="M198 6l4 10 11 1-8 7 3 11-10-6-10 6 3-11-8-7 11-1z" fill="#ffe38a"/></svg>';
  var DEER = '<svg viewBox="0 0 120 90" xmlns="http://www.w3.org/2000/svg" fill="#8a5a33"><ellipse cx="52" cy="48" rx="30" ry="17"/><path d="M30 58l-6 26h6l9-24zM46 62l-1 24h6l5-24zM66 62l8 23h6l-7-27zM76 54l17 28h6L86 48z"/>' +
    '<path d="M72 44l14-22 12 4-8 28z"/><ellipse cx="95" cy="22" rx="13" ry="9"/><circle cx="108" cy="24" r="4.5" fill="#d6212a"/><circle cx="96" cy="19" r="2" fill="#222"/>' +
    '<path d="M90 14c-6-8-4-12-2-12M88 8l-8-2M92 13c0-9 4-11 7-10M96 6l8-2" stroke="#6b4424" stroke-width="3" fill="none" stroke-linecap="round"/><circle cx="22" cy="42" r="5"/></svg>';

  function svgEl(cls, svg) { var e = document.createElement('span'); e.className = cls; e.innerHTML = svg; return e; }
  function makeHat() {
    var h = svgEl('xmas-hat', HAT);
    var p = svgEl('xmas-pom', POM);
    h.appendChild(p);
    return h;
  }

  /* ---------- état ---------- */
  var root = null, active = false, level = 'full', timers = {}, observer = null, queued = false;
  function isKid() { var p = IPTV.profiles.current(); return !!(p && p.type === 'kid'); }
  function full() { return active && level === 'full'; }
  function playing() { return document.body.classList.contains('playing'); } // posé par le lecteur
  function t(k, v) { return IPTV.i18n.t(k, v); }

  /* ---------- neige : un canvas, un requestAnimationFrame ---------- */
  var snow = { canvas: null, ctx: null, flakes: [], sprite: null, raf: 0, last: 0, frames: 0, since: 0, limit: 0 };
  function baseCount() { return window.AndroidApp ? 20 : 40; } // Chromecast : moitié moins que la TV
  function wanted() { var n = Math.round(baseCount() * (isKid() ? 1.4 : 1)); return snow.limit ? Math.min(n, snow.limit) : n; }
  function sprite() {
    var c = document.createElement('canvas'); c.width = c.height = 24;
    var x = c.getContext('2d'), g = x.createRadialGradient(12, 12, 1, 12, 12, 11);
    g.addColorStop(0, 'rgba(255,255,255,.95)'); g.addColorStop(0.5, 'rgba(235,245,255,.7)'); g.addColorStop(1, 'rgba(235,245,255,0)');
    x.fillStyle = g; x.beginPath(); x.arc(12, 12, 11, 0, 6.3); x.fill();
    return c;
  }
  function flake(anywhere) {
    return { x: Math.random() * 1920, y: anywhere ? Math.random() * 1080 : -20, s: 8 + Math.random() * 12, v: 28 + Math.random() * 42,
      a: Math.random() * 6.28, w: 0.6 + Math.random() * 0.9, d: 14 + Math.random() * 22 };
  }
  function snowFrame(ts) {
    snow.raf = requestAnimationFrame(snowFrame);
    if (!snow.canvas.parentNode) root.appendChild(snow.canvas); // l'écran a été reconstruit
    var dt = snow.last ? Math.min(0.05, (ts - snow.last) / 1000) : 0.016;
    snow.last = ts;
    // Cadence mesurée : sous 45 images/s sur 3 s, moitié moins de flocons (jamais sous 8)
    snow.frames++;
    if (!snow.since) snow.since = ts;
    if (ts - snow.since > 3000) {
      if (snow.frames / ((ts - snow.since) / 1000) < 45 && snow.flakes.length > 8) snow.limit = Math.max(8, Math.floor(snow.flakes.length / 2));
      snow.frames = 0; snow.since = ts;
    }
    var n = wanted();
    while (snow.flakes.length < n) snow.flakes.push(flake(true));
    if (snow.flakes.length > n) snow.flakes.length = n;
    var ctx = snow.ctx;
    ctx.clearRect(0, 0, 1920, 1080);
    for (var i = 0; i < snow.flakes.length; i++) {
      var f = snow.flakes[i];
      f.y += f.v * dt; f.a += f.w * dt;
      if (f.y > 1090) { snow.flakes[i] = f = flake(false); }
      ctx.drawImage(snow.sprite, f.x + Math.sin(f.a) * f.d, f.y, f.s, f.s);
    }
  }
  function snowStart() {
    if (snow.raf || !root) return;
    if (!snow.canvas) {
      snow.canvas = document.createElement('canvas');
      snow.canvas.className = 'xmas-snow'; snow.canvas.width = 1920; snow.canvas.height = 1080;
      snow.ctx = snow.canvas.getContext('2d');
      if (!snow.ctx) return;
      snow.sprite = sprite();
    }
    if (!snow.canvas.parentNode) root.appendChild(snow.canvas);
    snow.last = 0; snow.since = 0; snow.frames = 0;
    snow.raf = requestAnimationFrame(snowFrame);
  }
  function snowStop() {
    if (snow.raf) cancelAnimationFrame(snow.raf);
    snow.raf = 0;
    if (snow.canvas && snow.canvas.parentNode) snow.canvas.parentNode.removeChild(snow.canvas);
  }

  /* ---------- renne (profils enfants) ---------- */
  function deerLater() {
    clearTimeout(timers.deer);
    timers.deer = setTimeout(function () {
      if (full() && isKid() && !playing() && !document.hidden && root) {
        var d = svgEl('xmas-deer', DEER);
        root.appendChild(d);
        setTimeout(function () { if (d.parentNode) d.parentNode.removeChild(d); }, 12500);
      }
      deerLater();
    }, 45000 + Math.random() * 15000);
  }

  /* ---------- guirlande + bonnet qui suivent le focus ---------- */
  var garland = null, bonnet = null;
  function buildGarland() {
    var g = document.createElement('span'); g.className = 'xmas-garland';
    for (var c = 0; c < 4; c++) {
      var layer = document.createElement('span'); layer.className = 'xg xg' + c;
      ['t', 'b', 'l', 'r'].forEach(function (s) { var i = document.createElement('i'); i.className = s; layer.appendChild(i); });
      g.appendChild(layer);
    }
    return g;
  }
  function onFocus(elm) {
    if (!garland) return;
    if (garland.parentNode) garland.parentNode.removeChild(garland);
    if (bonnet.parentNode) bonnet.parentNode.removeChild(bonnet);
    if (!active || !elm || !elm.classList) return;
    if (!(elm.classList.contains('poster') || elm.classList.contains('prof-tile') || elm.classList.contains('ep'))) return;
    (elm.querySelector('.poster-img') || elm.querySelector('.prof-avatar') || elm).appendChild(garland);
    elm.appendChild(bonnet);
    // relance le « pop » (lecture forcée d'une propriété pour redémarrer l'animation)
    bonnet.classList.remove('pop');
    if (level === 'full') { void bonnet.offsetWidth; bonnet.classList.add('pop'); }
  }

  /* ---------- décor : chapeaux, accueil, flocons, clochettes, étoile ---------- */
  function each(sel, fn) { Array.prototype.forEach.call(root.querySelectorAll(sel), fn); }
  function greetText(box) {
    var p = IPTV.profiles.current(), c = XMAS.countdown(new Date());
    var title = t('xmas.hello', { name: p ? p.name : '' });
    var sub = t(c.key, { n: c.n });
    var h = box.querySelector('.xmas-title-text'), s = box.querySelector('.xmas-count');
    if (h.textContent !== title) h.textContent = title;
    if (s.textContent !== sub) s.textContent = sub;
  }
  function decorate() {
    queued = false;
    if (!root || !active) return;
    each('.intro-logo, .menu-logo', function (n) { if (!n.querySelector('.xmas-hat')) n.appendChild(makeHat()); });
    // Logo de l'écran des profils : une image seule, le chapeau est posé à côté, aux mêmes coordonnées
    each('.prof-logo', function (n) {
      if (n.nextSibling && n.nextSibling.classList && n.nextSibling.classList.contains('xmas-hat')) return;
      var h = makeHat(); h.classList.add('on-prof');
      n.parentNode.insertBefore(h, n.nextSibling);
    });
    each('.home', function (home) {
      var box = home.querySelector('.xmas-greet');
      if (!box) {
        box = document.createElement('div'); box.className = 'xmas-greet';
        box.innerHTML = '<div class="xmas-title"><span class="xmas-title-text"></span><span class="xmas-shine"></span></div><div class="xmas-count"></div>';
        home.appendChild(box);
      }
      greetText(box);
    });
    each('.badge-done, .badge-corner', function (b) {
      if (b.nextSibling && b.nextSibling.classList && b.nextSibling.classList.contains('xmas-flake')) return;
      var f = svgEl('xmas-flake ' + (b.classList.contains('badge-done') ? 'at-done' : 'at-corner'), FLAKE);
      b.parentNode.insertBefore(f, b.nextSibling);
    });
    // Mêmes badges dans la liste des épisodes
    each('.ep-check, .ep-corner', function (b) {
      if (b.nextSibling && b.nextSibling.classList && b.nextSibling.classList.contains('xmas-flake')) return;
      b.parentNode.insertBefore(svgEl('xmas-flake in-ep', FLAKE), b.nextSibling);
    });
    each('.badge-ribbon.season', function (r) { if (!r.querySelector('.xmas-bell')) r.appendChild(svgEl('xmas-bell', BELL)); });
    each('.intro', function (i) {
      if (level === 'full' && !i.querySelector('.xmas-star')) i.appendChild(svgEl('xmas-star', STAR));
    });
  }
  // Regroupe les changements (défilement rapide des rangées) : au plus un passage toutes les 120 ms
  function later() { if (!queued) { queued = true; setTimeout(decorate, 120); } }

  function undecorate() {
    each('.xmas-hat, .xmas-greet, .xmas-flake, .xmas-bell, .xmas-star, .xmas-deer, .xmas-garland, .xmas-bonnet', function (n) { n.parentNode.removeChild(n); });
  }

  /* ---------- application de l'état ---------- */
  XMAS.refresh = function () {
    if (!root) return;
    var was = active;
    active = XMAS.active();
    level = XMAS.anim();
    var body = document.body;
    body.classList.toggle('xmas', active);
    body.classList.toggle('anim-reduced', level === 'reduced');
    body.classList.toggle('anim-off', level === 'off');
    if (full() && !playing() && !document.hidden) snowStart(); else snowStop();
    if (!active) { if (was) undecorate(); return; }
    decorate();
    if (IPTV.nav.current) onFocus(IPTV.nav.current());
  };

  XMAS.init = function () {
    if (observer || !IPTV.ui || !IPTV.ui.root) return;
    root = IPTV.ui.root;
    garland = buildGarland();
    bonnet = svgEl('xmas-bonnet', HAT);
    observer = new MutationObserver(function () { if (active) later(); });
    observer.observe(root, { childList: true, subtree: true });
    IPTV.bus.on('nav:focus', onFocus);
    IPTV.bus.on('profile:selected', function () { snow.limit = 0; XMAS.refresh(); });
    // Lecture vidéo : neige arrêtée dès que le lecteur pose la classe « playing », relancée ensuite
    var wasPlaying = false;
    new MutationObserver(function () {
      if (playing() === wasPlaying) return;
      wasPlaying = playing();
      if (wasPlaying) snowStop(); else XMAS.refresh();
    }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
    document.addEventListener('visibilitychange', function () { XMAS.refresh(); });
    // Passage de minuit (1er décembre / 1er janvier) sans redémarrage, et texte du compte à rebours
    timers.day = setInterval(function () { if (XMAS.active() !== active) XMAS.refresh(); else if (active) later(); }, 20000);
    deerLater();
    XMAS.refresh();
  };

  IPTV.xmas = XMAS;
})(window.IPTV);
