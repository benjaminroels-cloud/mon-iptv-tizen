(function (IPTV) {
  'use strict';
  var handlers = {};
  IPTV.bus = {
    on: function (evt, fn) { (handlers[evt] = handlers[evt] || []).push(fn); },
    off: function (evt, fn) {
      handlers[evt] = (handlers[evt] || []).filter(function (h) { return h !== fn; });
    },
    emit: function (evt, data) {
      (handlers[evt] || []).slice().forEach(function (h) {
        try { h(data); } catch (e) { console.error('[bus] ' + evt, e); }
      });
    }
  };
})(window.IPTV);
