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
  var uid = 0; // identifiants de dégradés uniques (plusieurs copies d'un même dessin dans la page)
  function lg(id, a, b, c) {
    return '<linearGradient id="' + id + '" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="' + a + '"/><stop offset=".55" stop-color="' + b +
      '"/><stop offset="1" stop-color="' + c + '"/></linearGradient>';
  }
  // Boules de fourrure : [x, y, rayon]
  function fur(list) {
    return list.map(function (c) { return '<circle cx="' + c[0] + '" cy="' + (c[1] + 2.5) + '" r="' + c[2] + '" fill="#c9d6ee"/>'; }).join('') +
      list.map(function (c) { return '<circle cx="' + c[0] + '" cy="' + c[1] + '" r="' + (c[2] - 0.6) + '" fill="#fff"/>'; }).join('');
  }
  function hatSvg() {
    var id = 'xh' + (++uid), band = [], i;
    for (i = 0; i < 10; i++) band.push([16 + i * 9.8, 78 + (i % 2 ? 1.5 : -1) - Math.sin(i / 9 * Math.PI) * 3, 10]);
    return '<svg viewBox="0 0 120 96" xmlns="http://www.w3.org/2000/svg"><defs>' + lg(id, '#ff5560', '#d41f2c', '#8e0f1c') + '</defs>' +
      '<path d="M15 76C17 44 36 14 62 7c24-6 41 8 47 38-9-11-21-15-29-10 11 11 18 25 20 41z" fill="url(#' + id + ')"/>' +
      '<path d="M80 35c11 11 18 25 20 41l-16 1c2-17-2-31-4-42z" fill="#7d0b17" opacity=".55"/>' +
      '<path d="M27 66C31 45 45 25 64 17" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round" opacity=".35"/>' +
      '<path d="M54 68c1-14 8-27 20-34" stroke="#7d0b17" stroke-width="2.5" fill="none" stroke-linecap="round" opacity=".5"/>' +
      fur(band) + '</svg>';
  }
  var POM = '<svg viewBox="0 0 40 40" xmlns="http://www.w3.org/2000/svg">' +
    fur([[20, 20, 13], [11, 15, 7], [29, 15, 7], [11, 26, 7], [29, 26, 7], [20, 9, 7], [20, 30, 7]]) + '<circle cx="15" cy="14" r="4" fill="#fff"/></svg>';
  function crystal(color, w) {
    var arm = '<path d="M0 0V-10M0-6l-3-3M0-6l3-3M0-3l-2-2M0-3l2-2" />', g = '';
    for (var a = 0; a < 360; a += 60) g += '<g transform="rotate(' + a + ')">' + arm + '</g>';
    return '<svg viewBox="-12 -12 24 24" xmlns="http://www.w3.org/2000/svg"><g fill="none" stroke="' + color + '" stroke-width="' + w + '" stroke-linecap="round">' + g + '</g></svg>';
  }
  var FLAKE = crystal('#eaf7ff', 1.8);
  var BELL = '<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path d="M12 3.5c-4 0-5.6 3-5.8 7-.1 3-.8 4.600-2.700 6.500h17c-1.900-1.900-2.600-3.500-2.700-6.500-.2-4-1.8-7-5.800-7z" fill="#ffd45c" stroke="#a8740a"/>' +
    '<path d="M9 7c-1 1.5-1.300 4-1.5 7" stroke="#fff6cf" stroke-width="1.6" fill="none" stroke-linecap="round"/><circle cx="12" cy="19.5" r="2.300" fill="#a8740a"/><path d="M12 3.500l-4-2v4zM12 3.500l4-2v4z" fill="#c8102e"/></svg>';
  var HOLLY = '<svg viewBox="0 0 64 48" xmlns="http://www.w3.org/2000/svg"><path d="M30 26C22 12 12 8 2 10c4 4 3 8 1 11 5-1 8 2 8 7 4-3 8-2 10 2 2-3 5-4 9-4z" fill="#1f8a46" stroke="#0e5a2b"/>' +
    '<path d="M34 26C42 12 52 8 62 10c-4 4-3 8-1 11-5-1-8 2-8 7-4-3-8-2-10 2-2-3-5-4-9-4z" fill="#27a356" stroke="#0e5a2b"/>' +
    '<g fill="#e3202f" stroke="#8e0f1c"><circle cx="27" cy="29" r="6"/><circle cx="38" cy="29" r="6"/><circle cx="32" cy="20" r="6"/></g><g fill="#ffd6d9"><circle cx="25" cy="27" r="1.600"/><circle cx="36" cy="27" r="1.600"/><circle cx="30" cy="18" r="1.600"/></g></svg>';
  var SPARK = '<svg viewBox="-12 -12 24 24" xmlns="http://www.w3.org/2000/svg"><path d="M0-12C1.5-3 3-1.500 12 0 3 1.500 1.500 3 0 12-1.500 3-3 1.500-12 0-3-1.500-1.500-3 0-12z" fill="#ffe9a3"/></svg>';
  function starSvg() {
    var id = 'xs' + (++uid);
    return '<svg viewBox="0 0 320 60" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="' + id + '" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="280" y2="0">' +
      '<stop offset="0" stop-color="#ffd76a" stop-opacity="0"/><stop offset="1" stop-color="#fff3c4"/></linearGradient></defs>' +
      '<path d="M0 30L282 22v16z" fill="url(#' + id + ')"/><path d="M60 17L270 27M90 45L270 34" stroke="url(#' + id + ')" stroke-width="2" fill="none"/>' +
      '<circle cx="288" cy="30" r="28" fill="#ffd76a" opacity=".18"/><circle cx="288" cy="30" r="17" fill="#ffd76a" opacity=".3"/>' +
      '<path d="M288 6c2.500 17 7 21.500 24 24-17 2.500-21.500 7-24 24-2.500-17-7-21.500-24-24 17-2.500 21.500-7 24-24z" fill="#fffbe6"/></svg>';
  }
  // Renne au galop (les pattes pivotent) ; nose = nez rouge pour le renne de tête
  function reindeer(x, nose) {
    function leg(cls, px) { return '<g class="xmas-leg ' + cls + '" style="transform-origin:' + px + 'px 52px"><path d="M' + px + ' 52l-3 14 3 14" stroke="#6e4325" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M' + (px - 1) + ' 80h5" stroke="#2c1a0d" stroke-width="4" stroke-linecap="round"/></g>'; }
    return '<g transform="translate(' + x + ',0)">' + leg('l2', 30) + leg('l1', 70) +
      '<ellipse cx="50" cy="48" rx="29" ry="15" fill="#9a6337"/><ellipse cx="50" cy="55" rx="20" ry="6" fill="#c79262" opacity=".7"/>' +
      '<path d="M66 44l14-22 11 5-9 27z" fill="#9a6337"/><ellipse cx="91" cy="23" rx="13" ry="8.5" fill="#a96f3f" transform="rotate(14 91 23)"/>' +
      '<path d="M84 17l-9-6 5 11z" fill="#7d4d29"/><circle cx="91" cy="20" r="1.800" fill="#1b120a"/><circle cx="103" cy="27" r="' + (nose ? 4.5 : 3) + '" fill="' + (nose ? '#ff2f3d' : '#3a2414') + '"/>' +
      '<path d="M86 14c-5-7-3-12 1-14M84 7l-8-3M91 14c0-8 5-11 9-12M95 6l8 1" stroke="#d8b98a" stroke-width="3" fill="none" stroke-linecap="round"/>' +
      '<path d="M66 40c4 8 10 12 16 13" stroke="#c8102e" stroke-width="4" fill="none"/><circle cx="76" cy="51" r="3.500" fill="#ffd45c"/>' +
      '<path d="M21 42l-9-7 7 13z" fill="#e9d3ae"/>' + leg('l1', 38) + leg('l2', 62) + '</g>';
  }
  var DEER = '<svg viewBox="0 0 360 92" xmlns="http://www.w3.org/2000/svg">' +
    '<path d="M104 52Q160 66 190 46T288 46" stroke="#c8102e" stroke-width="2.5" fill="none"/>' +
    '<rect x="26" y="26" width="22" height="22" rx="2" fill="#27a356"/><path d="M37 26v22M26 36h22" stroke="#ffd45c" stroke-width="3"/>' +
    '<rect x="50" y="18" width="26" height="30" rx="2" fill="#2f6fd0"/><path d="M63 18v30M50 31h26" stroke="#fff" stroke-width="3"/><circle cx="84" cy="34" r="13" fill="#8a5a2b"/>' +
    '<path d="M10 34c8 2 10 14 22 14h66c6 0 10-8 12-18 8 12 3 34-14 38H34C16 68 8 54 10 34z" fill="#c8102e"/><path d="M18 52c12 8 66 8 90 0" stroke="#ffd45c" stroke-width="4" fill="none"/>' +
    '<path d="M36 68v10M86 68v10M16 78h88c12 0 16-8 11-13" stroke="#ffd45c" stroke-width="4" fill="none" stroke-linecap="round"/>' +
    reindeer(138, false) + reindeer(240, true) + '</svg>';
  // Congère statique en bas d'écran
  var DRIFT = '<svg viewBox="0 0 1920 40" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">' +
    '<path d="M0 40V18C120 4 210 30 340 27s190-17 320-8 210 20 350 12 220-24 370-14 190 22 300 12 170-26 240-20v31z" fill="#eaf4ff" opacity=".2"/>' +
    '<path d="M0 40V30c150-12 260 12 420 4s270-10 420 0 300 8 460-4 260 2 380 4 180-12 240-10v16z" fill="#fff" opacity=".32"/></svg>';

  function svgEl(cls, svg) { var e = document.createElement('span'); e.className = cls; e.innerHTML = svg; return e; }
  function makeHat() {
    var h = svgEl('xmas-hat', hatSvg());
    h.appendChild(svgEl('xmas-pom', POM));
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
    g.addColorStop(0, 'rgba(255,255,255,.95)'); g.addColorStop(0.45, 'rgba(235,245,255,.65)'); g.addColorStop(1, 'rgba(235,245,255,0)');
    x.fillStyle = g; x.beginPath(); x.arc(12, 12, 11, 0, 6.3); x.fill();
    return c;
  }
  function crystalSprite() {
    var c = document.createElement('canvas'); c.width = c.height = 48;
    var x = c.getContext('2d');
    x.translate(24, 24); x.strokeStyle = '#f2f9ff'; x.lineWidth = 2.4; x.lineCap = 'round';
    for (var i = 0; i < 6; i++) {
      x.rotate(Math.PI / 3); x.beginPath();
      x.moveTo(0, 0); x.lineTo(0, -21); x.moveTo(0, -12); x.lineTo(-6, -18); x.moveTo(0, -12); x.lineTo(6, -18); x.moveTo(0, -6); x.lineTo(-4, -10); x.moveTo(0, -6); x.lineTo(4, -10);
      x.stroke();
    }
    return c;
  }
  // 3 plans : lointain (petit, pâle, lent), moyen, et quelques cristaux proches qui tournent
  var LAYERS = [{ s: 6, ds: 4, v: 20, a: 0.45 }, { s: 11, ds: 7, v: 38, a: 0.85 }, { s: 20, ds: 12, v: 55, a: 0.8 }];
  function flake(anywhere) {
    var r = Math.random(), z = r < 0.5 ? 0 : r < 0.84 ? 1 : 2, L = LAYERS[z];
    return { z: z, x: Math.random() * 1920, y: anywhere ? Math.random() * 1080 : -40, s: L.s + Math.random() * L.ds, v: L.v + Math.random() * 20,
      a: Math.random() * 6.28, w: 0.5 + Math.random() * 0.8, d: 10 + z * 12 + Math.random() * 14, r: Math.random() * 6.28, rv: (Math.random() - 0.5) * 0.9 };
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
      var px = f.x + Math.sin(f.a) * f.d;
      ctx.globalAlpha = LAYERS[f.z].a;
      if (f.z < 2) ctx.drawImage(snow.sprite, px, f.y, f.s, f.s);
      else {
        f.r += f.rv * dt;
        ctx.save(); ctx.translate(px, f.y); ctx.rotate(f.r); ctx.drawImage(snow.crystal, -f.s / 2, -f.s / 2, f.s, f.s); ctx.restore();
      }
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
      snow.crystal = crystalSprite();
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
  var garland = null, bonnet = null, cache = {};
  var BULBS = ['#ff4b55', '#ffcf3f', '#3fdc6e', '#4aa8ff'];
  // Points régulièrement répartis sur le pourtour (rectangle w × h), avec la direction vers l'intérieur
  function garlandSvg(w, h) {
    var m = 7, sides = [[m, m, w - m, m, 0, 1], [w - m, m, w - m, h - m, -1, 0], [w - m, h - m, m, h - m, 0, -1], [m, h - m, m, m, 1, 0]];
    var wire = 'M' + m + ' ' + m, bulbs = ['', '', '', ''], k = 0;
    sides.forEach(function (d) {
      var len = Math.abs(d[2] - d[0]) + Math.abs(d[3] - d[1]), n = Math.max(1, Math.round(len / 40));
      for (var i = 0; i < n; i++) {
        var x0 = d[0] + (d[2] - d[0]) * i / n, y0 = d[1] + (d[3] - d[1]) * i / n, x1 = d[0] + (d[2] - d[0]) * (i + 1) / n, y1 = d[1] + (d[3] - d[1]) * (i + 1) / n;
        wire += 'Q' + ((x0 + x1) / 2 + d[4] * 9) + ' ' + ((y0 + y1) / 2 + d[5] * 9) + ' ' + x1 + ' ' + y1;
        var cx = (x0 + x1) / 2 + d[4] * 4.5, cy = (y0 + y1) / 2 + d[5] * 4.5, c = k++ % 4, col = BULBS[c];
        var ang = Math.round(Math.atan2(d[5], d[4]) * 180 / Math.PI - 90 + (i % 2 ? 14 : -14));
        bulbs[c] += '<g transform="translate(' + cx.toFixed(1) + ' ' + cy.toFixed(1) + ') rotate(' + ang + ')"><circle cy="8" r="14" fill="' + col + '" opacity=".22"/>' +
          '<circle cy="8" r="9" fill="' + col + '" opacity=".35"/><rect x="-3.5" y="-1" width="7" height="6" rx="1.5" fill="#2b4a36"/>' +
          '<path d="M0 3c6 1 7 7 4.500 11C3 17 1 18 0 20c-1-2-3-3-4.500-6C-7 10-6 4 0 3z" fill="' + col + '"/>' +
          '<ellipse cx="-2" cy="9" rx="1.600" ry="3" fill="#fff" opacity=".8"/></g>';
      }
    });
    function layer(cls, inner) { return '<svg class="' + cls + '" viewBox="0 0 ' + w + ' ' + h + '" width="' + w + '" height="' + h + '">' + inner + '</svg>'; }
    // Les ampoules éteintes restent visibles (corps sombre) sous les calques qui clignotent
    var off = bulbs.join('').replace(/<circle[^>]*>/g, '').replace(/<ellipse[^>]*>/g, '');
    return layer('xg-wire', '<path d="' + wire + '" fill="none" stroke="#1d5b36" stroke-width="3"/><g opacity=".55">' + off + '</g>') +
      bulbs.map(function (b, i) { return layer('xg xg' + i, b); }).join('');
  }
  function drawGarland() {
    var w = garland.offsetWidth, h = garland.offsetHeight;
    if (!w || !h) return;
    var key = w + 'x' + h;
    if (garland.getAttribute('data-size') === key) return;
    garland.innerHTML = cache[key] || (cache[key] = garlandSvg(w, h));
    garland.setAttribute('data-size', key);
  }
  function onFocus(elm) {
    if (!garland) return;
    if (garland.parentNode) garland.parentNode.removeChild(garland);
    if (bonnet.parentNode) bonnet.parentNode.removeChild(bonnet);
    if (!active || !elm || !elm.classList) return;
    if (!(elm.classList.contains('poster') || elm.classList.contains('prof-tile') || elm.classList.contains('ep'))) return;
    (elm.querySelector('.poster-img') || elm.querySelector('.prof-avatar') || elm).appendChild(garland);
    elm.appendChild(bonnet);
    drawGarland();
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
        box.innerHTML = '<span class="xmas-holly">' + HOLLY + '</span><div class="xmas-title"><span class="xmas-title-text"></span><span class="xmas-shine"></span></div>' +
          '<div class="xmas-count"></div><span class="xmas-twinkle t1">' + SPARK + '</span><span class="xmas-twinkle t2">' + SPARK + '</span><span class="xmas-twinkle t3">' + SPARK + '</span>';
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
    if (!root.querySelector('.xmas-drift')) root.appendChild(svgEl('xmas-drift', DRIFT));
    each('.badge-ribbon.season', function (r) { if (!r.querySelector('.xmas-bell')) r.appendChild(svgEl('xmas-bell', BELL)); });
    each('.intro', function (i) {
      if (level !== 'full' || i.querySelector('.xmas-star')) return;
      i.appendChild(svgEl('xmas-star', starSvg()));
      for (var k = 1; k <= 6; k++) i.appendChild(svgEl('xmas-dust d' + k, SPARK));
    });
  }
  // Regroupe les changements (défilement rapide des rangées) : au plus un passage toutes les 120 ms
  function later() { if (!queued) { queued = true; setTimeout(decorate, 120); } }

  function undecorate() {
    each('.xmas-drift, .xmas-dust, .xmas-hat, .xmas-greet, .xmas-flake, .xmas-bell, .xmas-star, .xmas-deer, .xmas-garland, .xmas-bonnet', function (n) { n.parentNode.removeChild(n); });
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
    garland = document.createElement('span'); garland.className = 'xmas-garland';
    bonnet = makeHat(); bonnet.className = 'xmas-bonnet';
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
