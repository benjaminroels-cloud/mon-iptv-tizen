(function (IPTV) {
  'use strict';
  var util = {};

  // el('div.card#x', {attr}, [children|text])
  util.el = function (sel, attrs, children) {
    var m = sel.match(/^([a-z0-9]+)?((?:[.#][\w-]+)*)$/i) || [];
    var node = document.createElement(m[1] || 'div');
    (m[2] || '').replace(/([.#])([\w-]+)/g, function (_, t, v) {
      if (t === '.') node.classList.add(v); else node.id = v;
    });
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v === undefined || v === null || v === false) return;
        if (k === 'text') node.textContent = v;
        else if (k === 'html') node.innerHTML = v;
        else if (k === 'style' && typeof v === 'object') Object.assign(node.style, v);
        else if (k.indexOf('on') === 0 && typeof v === 'function') node.addEventListener(k.slice(2), v);
        else node.setAttribute(k, v === true ? '' : v);
      });
    }
    if (children !== undefined) {
      (Array.isArray(children) ? children : [children]).forEach(function (c) {
        if (c === null || c === undefined || c === false) return;
        node.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
      });
    }
    return node;
  };

  util.norm = function (s) {
    return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
  };

  util.uid = function () {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  };

  util.hash = function (s) {
    var h = 5381;
    s = String(s);
    for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36);
  };

  util.pad = function (n) { return (n < 10 ? '0' : '') + n; };

  // secondes → "1:02:03" ou "2:03"
  util.fmtTime = function (sec) {
    sec = Math.max(0, Math.floor(sec || 0));
    var h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    return (h ? h + ':' + util.pad(m) : m) + ':' + util.pad(s);
  };

  // ms → "20:45"
  util.fmtClock = function (ms) {
    var d = new Date(ms);
    return util.pad(d.getHours()) + ':' + util.pad(d.getMinutes());
  };

  util.fetchText = function (url, ms) {
    return new Promise(function (resolve, reject) {
      var x = new XMLHttpRequest();
      x.open('GET', url, true);
      x.timeout = ms || 30000;
      x.onload = function () {
        if (x.status >= 200 && x.status < 300) resolve(x.responseText);
        else reject(new Error('HTTP ' + x.status));
      };
      x.onerror = function () { reject(new Error('Réseau')); };
      x.ontimeout = function () { reject(new Error('Délai dépassé')); };
      x.send();
    });
  };

  util.fetchJSON = function (url, ms) {
    return util.fetchText(url, ms).then(function (t) { return JSON.parse(t); });
  };

  util.debounce = function (fn, ms) {
    var t;
    return function () {
      var a = arguments, self = this;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(self, a); }, ms);
    };
  };

  IPTV.util = util;
})(window.IPTV);
