/*
 * Équivalents Android des API Tizen utilisées par l'appli :
 * - webapis.avplay -> ExoPlayer natif (interface « AV » de MainActivity) ;
 * - tizen.application -> fermeture de l'appli.
 * Pas de tizen.filesystem : l'appli le détecte et masque la sauvegarde sur clé USB.
 */
(function () {
  'use strict';
  if (!window.AV) return;
  var listener = {}, cbs = {}, seq = 0;

  function reg(ok, err) {
    var id = ++seq;
    cbs[id] = { ok: ok, err: err };
    return id;
  }
  // Appelé par Java : réponse d'un appel asynchrone (prepareAsync, seekTo)
  window.__avcb = function (kind, id, msg) {
    var c = cbs[id];
    delete cbs[id];
    if (!c) return;
    var fn = kind === 'ok' ? c.ok : c.err;
    if (typeof fn === 'function') { try { fn(msg); } catch (e) { console.error('[avplay]', e); } }
  };
  // Appelé par Java : événement du lecteur (onbufferingstart, onerror, onsubtitlechange…)
  window.__avev = function (name, a, b) {
    var fn = listener[name];
    if (typeof fn === 'function') { try { fn(a, b); } catch (e) { console.error('[avplay]', e); } }
  };

  window.webapis = window.webapis || {};
  window.webapis.avplay = {
    open: function (url) { cbs = {}; AV.open(String(url)); },
    setDisplayRect: function () {},
    setListener: function (l) { listener = l || {}; },
    setTimeoutForBuffering: function () {},
    setStreamingProperty: function () {},
    prepareAsync: function (ok, err) { AV.prepare(reg(ok, err)); },
    seekTo: function (ms, ok, err) { AV.seek(Number(ms) || 0, ok || err ? reg(ok, err) : 0); },
    play: function () { AV.play(); },
    pause: function () { AV.pause(); },
    stop: function () { AV.stop(); },
    close: function () { AV.close(); },
    suspend: function () { AV.pause(); },
    restore: function () {},
    getState: function () { return AV.state(); },
    getCurrentTime: function () { return AV.time(); },
    getDuration: function () { return AV.duration(); },
    getTotalTrackInfo: function () { return JSON.parse(AV.tracks()); },
    getCurrentStreamInfo: function () { return JSON.parse(AV.current()); },
    setSilentSubtitle: function (off) { AV.silentSubs(!!off); },
    setSelectTrack: function (type, index) { AV.selectTrack(String(type), Number(index)); },
    setDisplayMethod: function (m) { AV.display(String(m)); },
    // Vitesse décimale (0,5 à 2) : propre à la coquille Android ; absente sur une coquille ancienne
    setRate: AV.rate ? function (r) { AV.rate(Number(r)); } : undefined,
    // Miniatures de la barre de progression (coquille Android récente)
    thumbs: AV.thumbStart ? {
      start: function (url) { AV.thumbStart(String(url)); }, get: function (sec, id) { AV.thumb(Number(sec), id | 0); },
      stop: function () { AV.thumbStop(); }, hold: function () { AV.hold(); }, resume: function (sec) { AV.resume(Math.floor(sec * 1000)); }
    } : undefined
  };

  window.tizen = window.tizen || {};
  window.tizen.application = {
    getCurrentApplication: function () { return { exit: function () { AndroidApp.exit(); } }; }
  };
})();
