(function (IPTV) {
  'use strict';
  var util = IPTV.util, el = util.el, t = function (k, v) { return IPTV.i18n.t(k, v); };

  /* ------------------------------------------------------------------
   * Backends : AVPlay (TV) ou <video> (navigateur de développement).
   * Interface commune : open(url, cb) , play, pause, seek(sec), time(), duration(),
   * tracks() -> {audio:[{index,label}], text:[...]}, setTrack(type, index), aspect(mode), close()
   * cb = {onReady, onEnd, onError, onBuffering(bool), onSubtitle(text)}
   * ------------------------------------------------------------------ */
  function avplayBackend() {
    var av = webapis.avplay, cbs = {}, obj = null;
    function lang(extra) {
      try { var e = JSON.parse(extra); return (e.language || e.track_lang || e.lang || '').toUpperCase(); } catch (x) { return ''; }
    }
    var ASPECT = {
      auto: 'PLAYER_DISPLAY_MODE_AUTO_ASPECT_RATIO', fit: 'PLAYER_DISPLAY_MODE_LETTER_BOX',
      full: 'PLAYER_DISPLAY_MODE_FULL_SCREEN', zoom: 'PLAYER_DISPLAY_MODE_CROPPED_FULL'
    };
    return {
      name: 'avplay',
      mount: function (container) {
        obj = el('object#av-player', { type: 'application/avplayer' });
        container.appendChild(obj);
      },
      open: function (url, cb, startSec) {
        cbs = cb;
        try { av.stop(); av.close(); } catch (e) { /* rien */ }
        av.open(url);
        av.setDisplayRect(0, 0, 1920, 1080);
        av.setListener({
          onbufferingstart: function () { cbs.onBuffering(true); },
          onbufferingcomplete: function () { cbs.onBuffering(false); },
          onstreamcompleted: function () { cbs.onEnd(); },
          onerror: function (e) { cbs.onError(String(e)); },
          onsubtitlechange: function (dur, text) { cbs.onSubtitle(text, dur); },
          onevent: function () {}, oncurrentplaytime: function () {}, ondrmevent: function () {}
        });
        try { av.setTimeoutForBuffering(20); } catch (e) { /* optionnel */ }
        // Flux adaptatifs : démarrer sur la meilleure qualité possible
        try { if (/\.m3u8(\?|$)/i.test(url)) av.setStreamingProperty('ADAPTIVE_INFO', 'STARTBITRATE=HIGHEST'); } catch (e) { /* optionnel */ }
        // Réponses d'un flux remplacé entre-temps (changement de qualité, zapping) : ignorées
        av.prepareAsync(function () {
          if (cbs !== cb) return;
          var go = function () { if (cbs !== cb) return; av.play(); cb.onReady(); };
          if (startSec > 0) av.seekTo(Math.floor(startSec * 1000), go, go); else go();
        }, function (e) { if (cbs === cb) cb.onError(String(e)); });
      },
      play: function () { try { av.play(); } catch (e) { /* rien */ } },
      pause: function () { try { av.pause(); } catch (e) { /* rien */ } },
      paused: function () { try { return av.getState() === 'PAUSED'; } catch (e) { return false; } },
      seek: function (sec) { try { av.seekTo(Math.max(0, Math.floor(sec * 1000)), function () {}, function () {}); } catch (e) { /* rien */ } },
      // Vitesse : AVPlay (Samsung) n'accepte que des entiers ; la coquille Android (ExoPlayer) accepte tout
      speeds: function () { return av.setRate ? [0.5, 0.75, 1, 1.25, 1.5, 2] : [1, 2]; },
      setSpeed: function (r) {
        try { if (av.setRate) av.setRate(r); else av.setSpeed(r); return true; } catch (e) { console.warn('[player] vitesse', e); return false; }
      },
      time: function () { try { return av.getCurrentTime() / 1000; } catch (e) { return 0; } },
      duration: function () { try { var d = av.getDuration(); return d > 0 ? d / 1000 : 0; } catch (e) { return 0; } },
      tracks: function () {
        var out = { audio: [], text: [] };
        try {
          av.getTotalTrackInfo().forEach(function (tr) {
            var l = lang(tr.extra_info);
            if (tr.type === 'AUDIO') out.audio.push({ index: tr.index, label: l || ('Piste ' + (out.audio.length + 1)) });
            if (tr.type === 'TEXT' || tr.type === 'SUBTITLE') out.text.push({ index: tr.index, label: l || ('Sous-titres ' + (out.text.length + 1)) });
          });
          var cur = av.getCurrentStreamInfo() || [];
          cur.forEach(function (c) {
            var list = c.type === 'AUDIO' ? out.audio : (c.type === 'TEXT' ? out.text : null);
            if (list) list.forEach(function (x) { x.active = x.index === c.index; });
          });
        } catch (e) { /* pas d'info de pistes */ }
        return out;
      },
      setTrack: function (type, index) {
        try {
          if (type === 'text' && index < 0) { av.setSilentSubtitle(true); return; }
          if (type === 'text') av.setSilentSubtitle(false);
          av.setSelectTrack(type === 'audio' ? 'AUDIO' : 'TEXT', index);
        } catch (e) { console.warn('[player] piste', e); }
      },
      aspect: function (mode) {
        try { av.setDisplayMethod(ASPECT[mode] || ASPECT.auto); }
        catch (e) { try { av.setDisplayMethod(ASPECT.full); } catch (e2) { /* rien */ } }
      },
      suspend: function () { try { av.suspend(); } catch (e) { /* rien */ } },
      restore: function () { try { av.restore(); } catch (e) { /* rien */ } },
      close: function () { try { av.stop(); av.close(); } catch (e) { /* rien */ } }
    };
  }

  function videoBackend() {
    var v = null, cbs = {}, hls = null;
    var FIT = { auto: 'contain', fit: 'contain', full: 'fill', zoom: 'cover' };
    return {
      name: 'video',
      mount: function (container) {
        v = el('video#av-video', { playsinline: true });
        container.appendChild(v);
        v.addEventListener('ended', function () { cbs.onEnd && cbs.onEnd(); });
        v.addEventListener('error', function () { cbs.onError && cbs.onError('code ' + (v.error ? v.error.code : '?')); });
        v.addEventListener('waiting', function () { cbs.onBuffering && cbs.onBuffering(true); });
        v.addEventListener('playing', function () { cbs.onBuffering && cbs.onBuffering(false); });
      },
      open: function (url, cb, startSec) {
        cbs = cb;
        v.src = url;
        v.onloadedmetadata = function () {
          if (startSec > 0) v.currentTime = startSec;
          v.play().then(function () { if (cbs === cb) cb.onReady(); }, function (e) { if (cbs === cb) cb.onError(String(e)); });
          v.onloadedmetadata = null;
        };
      },
      play: function () { v.play(); }, pause: function () { v.pause(); }, paused: function () { return v.paused; },
      seek: function (s) { v.currentTime = Math.max(0, s); },
      speeds: function () { return [0.5, 0.75, 1, 1.25, 1.5, 2]; },
      setSpeed: function (r) { v.playbackRate = r; return true; },
      time: function () { return v.currentTime || 0; },
      duration: function () { return isFinite(v.duration) ? v.duration : 0; },
      tracks: function () {
        var out = { audio: [], text: [] }, at = v.audioTracks || [], tt = v.textTracks || [];
        for (var i = 0; i < at.length; i++) out.audio.push({ index: i, label: at[i].language || ('Piste ' + (i + 1)), active: at[i].enabled });
        for (var j = 0; j < tt.length; j++) out.text.push({ index: j, label: tt[j].language || ('Sous-titres ' + (j + 1)), active: tt[j].mode === 'showing' });
        return out;
      },
      setTrack: function (type, index) {
        var list = type === 'audio' ? (v.audioTracks || []) : (v.textTracks || []);
        for (var i = 0; i < list.length; i++) {
          if (type === 'audio') list[i].enabled = i === index; else list[i].mode = i === index ? 'showing' : 'disabled';
        }
      },
      aspect: function (mode) { v.style.objectFit = FIT[mode] || 'contain'; },
      suspend: function () { v.pause(); }, restore: function () {},
      close: function () { if (hls) hls.destroy(); v.removeAttribute('src'); v.load(); }
    };
  }

  /* ------------------------------------------------------------------ */
  var backend = null, layer = null, root = null;
  var S = null; // état de la session de lecture
  // Sous-titres désactivés par défaut ; activés depuis le menu : gardés jusqu'à la fermeture de l'appli
  var subsOn = false;
  var curSpeed = 1;
  var sleepAt = 0, sleepTimer = null, sleepWarned = false; // minuteur de mise en veille (0 = désactivé) // vitesse de lecture, gardée d'un épisode à l'autre jusqu'à la fermeture du lecteur
  var hideTimer = null, saveTimer = null, tickTimer = null, numTimer = null, countdownTimer = null;

  function settings() { return IPTV.store.get('settings', {}) || {}; }

  function ensureMounted() {
    if (root) return;
    var useAv = !!(window.webapis && webapis.avplay);
    backend = useAv ? avplayBackend() : videoBackend();
    root = el('div#player.player', {}, [
      el('div.player-video'),
      el('div.player-subs'),
      el('div.player-spinner'),
      el('div.player-num'),
      el('div.player-osd'),
      el('div.player-panel'),
      el('div.player-next'),
      el('div.player-sleep'),
      el('div.player-vol'),
      el('div.player-error')
    ]);
    backend.mount(root.querySelector('.player-video'));
    document.body.appendChild(root);
    document.addEventListener('visibilitychange', function () {
      if (!S) return;
      if (document.hidden) { saveProgress(); backend.suspend(); } else { backend.restore(); }
    });
  }

  function q(sel) { return root.querySelector(sel); }

  function isLive() { return S && S.item.kind === 'live'; }

  /* ---------- Progression ---------- */
  function saveProgress() {
    if (!S || isLive() || !S.started) return;
    var pos = backend.time(), dur = backend.duration() || S.item.dur || 0;
    if (pos < 5) return;
    var it = S.item;
    IPTV.watch.setProgress(it.id, pos, dur, { kind: it.kind, seriesId: it.seriesId, season: it.season, episode: it.episode, name: it.name });
  }

  /* ---------- OSD (bandeau d'info) ---------- */
  function osdHtml() {
    var it = S.item, rows = [];
    if (isLive()) {
      var now = IPTV.epg.now(it), next = IPTV.epg.next(it);
      var pct = now ? Math.min(100, (Date.now() - now.start) / (now.stop - now.start) * 100) : 0;
      rows.push(el('div.osd-head', {}, [
        el('div.osd-num', { text: String(it.num || '') }),
        it.logo ? el('img.osd-logo', { src: it.logo, onerror: function () { this.style.display = 'none'; } }) : null,
        el('div.osd-title', { text: it.name }),
        el('div.osd-clock', { text: util.fmtClock(Date.now()) })
      ]));
      // Chaîne regroupée : toutes les qualités affichées, ◀ ▶ pour choisir, OK pour passer à la qualité choisie
      if (S.variant) {
        var vs = it.variants;
        if (S.qSel === undefined || S.qSel < 0 || S.qSel >= vs.length) S.qSel = vs.indexOf(S.variant);
        rows.push(el('div.osd-qualities', {}, [el('span.osd-label', { text: t('player.quality') })].concat(vs.map(function (v, i) {
          return el('span.osd-q' + (v === S.variant ? '.cur' : '') + (S.qMode && i === S.qSel ? '.sel' : ''), { text: v._label });
        })).concat([el('span.osd-qhint', { text: t(S.qMode ? 'player.qualityPick' : 'player.qualityHint') })])));
      }
      if (now) {
        rows.push(el('div.osd-prog', {}, [
          el('span.osd-label', { text: t('player.now') }),
          el('span.osd-time', { text: util.fmtClock(now.start) + ' – ' + util.fmtClock(now.stop) }),
          el('span.osd-ptitle', { text: now.title })
        ]));
        rows.push(el('div.osd-bar', {}, el('div.osd-fill', { style: { width: pct + '%' } })));
        if (now.desc) rows.push(el('div.osd-desc', { text: now.desc }));
      } else rows.push(el('div.osd-prog', { text: t('player.noEpg') }));
      if (next) {
        rows.push(el('div.osd-prog.osd-next', {}, [
          el('span.osd-label', { text: t('player.nextProg') }),
          el('span.osd-time', { text: util.fmtClock(next.start) }),
          el('span.osd-ptitle', { text: next.title })
        ]));
      }
    } else {
      var pos = S.seek ? S.seek.target : backend.time(), dur = backend.duration() || it.dur || 0;
      var title = it.kind === 'episode' && S.seriesName
        ? S.seriesName + ' — S' + util.pad(it.season) + 'E' + util.pad(it.episode) + (it.name && !/^S\d/i.test(it.name) ? ' · ' + it.name : '')
        : it.name;
      rows.push(el('div.osd-head', {}, [
        el('div.osd-title', { text: title }),
        el('div.osd-clock', { text: util.fmtClock(Date.now()) })
      ]));
      rows.push(el('div.osd-timeline', {}, [
        el('span.osd-time', { text: util.fmtTime(pos) }),
        el('div.osd-barbox' + (S.onBar && S.ctrl < 0 ? '.on' : ''), {}, [
          el('div.osd-bar', {}, el('div.osd-fill', { style: { width: (dur ? pos / dur * 100 : 0) + '%' } })),
          // Avance / retour rapide : bulle avec l'heure visée au-dessus de la barre
          S.onBar && S.ctrl < 0 ? el('div.osd-knob', { style: { left: (dur ? pos / dur * 100 : 0) + '%' } }) : null,
          S.seek ? el('div.osd-bubble' + (S.seek.thumbs ? '.thumb' : ''), { style: { left: Math.max(S.seek.thumbs ? 14 : 3, Math.min(S.seek.thumbs ? 86 : 97, dur ? pos / dur * 100 : 0)) + '%' } }, [
            S.seek.thumbs ? el('div.osd-tw', {}, el('img' + (S.seek.img ? '.ok' : ''), { src: S.seek.img || '', alt: '' })) : null,
            el('span', { text: util.fmtTime(pos) })
          ]) : null
        ]),
        el('span.osd-time', { text: dur ? '-' + util.fmtTime(dur - pos) : '' })
      ]));
      if (backend.paused()) rows.push(el('div.osd-paused', { text: '❚❚' }));
      var cs = controls();
      if (S.ctrl >= cs.length) S.ctrl = cs.length - 1;
      rows.push(el('div.osd-ctrls', {}, cs.map(function (c, i) {
        return el('span.osd-btn' + (i === S.ctrl ? '.sel' : '') + (c.on ? '.on' : ''), { 'data-id': c.id, html: svg(c.icon) + (c.badge ? '<b>' + c.badge + '</b>' : '') });
      }).concat([el('span.osd-cap', { text: S.ctrl >= 0 && cs[S.ctrl] ? cs[S.ctrl].label : '' })])));
    }
    // Touches de couleur toujours actives, mais plus affichées : tout passe par OK et la barre / le menu
    rows.push(el('div.osd-hints', {}, [el('span.osd-hint', { text: isLive() ? t('player.longOk') : (S.ctrl >= 0 ? t('player.ctrlHint') : S.onBar ? t('player.barHint') : t('player.vodHint')) })]));
    return rows;
  }

  /* ---------- Barre de commandes (films, épisodes) : ◀ ▶ pour choisir, OK pour valider ---------- */
  function controls() {
    var list = [], ep = !!(S.list && S.list.length > 1);
    if (ep && S.index > 0) list.push({ id: 'prev', icon: 'prev', label: t('player.prevEp'), run: function () { playIndex(S.index - 1); } });
    list.push({ id: 'back', icon: 'back', label: t('player.back10'), run: function () { seekBy(-10); } });
    list.push({ id: 'play', icon: backend.paused() ? 'play' : 'pause', label: t(backend.paused() ? 'player.play' : 'player.pause'), run: function () { togglePause(); saveProgress(); } });
    list.push({ id: 'fwd', icon: 'fwd', label: t('player.fwd10'), run: function () { seekBy(10); } });
    if (hasNext()) list.push({ id: 'next', icon: 'next', label: t('player.nextEp'), run: function () { playIndex(S.index + 1); } });
    list.push({ id: 'subs', icon: 'subs', on: subsOn, label: t('player.subs') + ' : ' + t(subsOn ? 'player.on' : 'player.off'), run: toggleSubs });
    list.push({ id: 'speed', icon: 'speed', badge: curSpeed !== 1 ? fmtSpeed(curSpeed) : '', on: curSpeed !== 1, label: t('player.speed') + ' ' + fmtSpeed(curSpeed), run: function () { openPanel('speed'); } });
    list.push({ id: 'sleep', icon: 'sleep', badge: sleepAt ? sleepLeftMin() + ' min' : '', on: !!sleepAt, label: sleepAt ? t('player.sleepLeft', { m: sleepLeftMin() }) : t('player.sleep'), run: function () { openPanel('sleep'); } });
    list.push({ id: 'more', icon: 'more', label: t('player.options') + '…', run: function () { openPanel('menu'); } });
    return list;
  }
  /* ---------- Mise en veille : arrête la lecture et ferme l'appli au bout de la durée choisie ----------
   * Une appli ne peut pas éteindre la TV (Samsung) ni le Chromecast : une fois l'appli fermée, chacun se met en veille
   * selon ses propres réglages. Avertissement 60 s avant : OK pour annuler.
   */
  function fmtDur(m) { return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + (m % 60) : ''); }
  function sleepLeftMin() { return Math.max(1, Math.ceil((sleepAt - Date.now()) / 60000)); }
  function setSleep(m) {
    clearInterval(sleepTimer); sleepTimer = null; sleepWarned = false;
    sleepAt = m ? Date.now() + m * 60000 : 0;
    if (root) q('.player-sleep').classList.remove('show');
    if (sleepAt) sleepTimer = setInterval(sleepTick, 1000);
  }
  function sleepTick() {
    var left = Math.round((sleepAt - Date.now()) / 1000);
    // Bandeau affiché : temps restant mis à jour (badge du bouton et nom du bouton choisi)
    var b = S && root.querySelector('.osd-btn[data-id="sleep"]');
    if (b && left > 0) {
      b.innerHTML = svg('sleep') + '<b>' + sleepLeftMin() + ' min</b>';
      if (b.classList.contains('sel')) q('.osd-cap').textContent = t('player.sleepLeft', { m: sleepLeftMin() });
    }
    if (left <= 0) {
      setSleep(0);
      if (S) close();
      // Chromecast autorisé (administrateur ou accessibilité) : vraie mise en veille de l'appareil ; sinon on ferme l'appli
      try { if (window.AndroidApp && AndroidApp.sleep) AndroidApp.sleep(); } catch (e) { /* ancienne coquille */ }
      if (IPTV.app.quit) IPTV.app.quit();
      return;
    }
    if (left <= 60) {
      sleepWarned = true;
      var box = q('.player-sleep');
      box.textContent = t('player.sleepWarn', { s: left });
      box.classList.toggle('show', !!S);
      if (!S && left === 60) IPTV.ui.toast(t('player.sleepWarn', { s: 60 }), 8000);
    }
  }
  var ICONS = {
    prev: '<path d="M6 5v14"/><path d="M19 5 9 12l10 7z" fill="currentColor"/>',
    next: '<path d="M18 5v14"/><path d="M5 5l10 7-10 7z" fill="currentColor"/>',
    back: '<path d="M4 12a8 8 0 1 0 2.6-5.9"/><path d="M4 3v4.5h4.5"/><text x="12.5" y="15.3" font-size="7.5" font-weight="800" text-anchor="middle" fill="currentColor" stroke="none">10</text>',
    fwd: '<path d="M20 12a8 8 0 1 1-2.6-5.9"/><path d="M20 3v4.5h-4.5"/><text x="11.5" y="15.3" font-size="7.5" font-weight="800" text-anchor="middle" fill="currentColor" stroke="none">10</text>',
    play: '<path d="M7 4.5v15l12.5-7.5z" fill="currentColor"/>',
    pause: '<path d="M7 4.5v15M17 4.5v15" stroke-width="4"/>',
    subs: '<rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M10.5 10.2a2.3 2.3 0 1 0 0 3.6M17.5 10.2a2.3 2.3 0 1 0 0 3.6"/>',
    speed: '<path d="M4 18.5a9 9 0 1 1 16 0"/><path d="M12 14.5l4.5-5"/><circle cx="12" cy="14.5" r="1.2" fill="currentColor"/>',
    sleep: '<path d="M20.5 13.5A8.5 8.5 0 1 1 10.5 3.5a6.6 6.6 0 0 0 10 10z"/>',
    more: '<circle cx="5" cy="12" r="1.8" fill="currentColor"/><circle cx="12" cy="12" r="1.8" fill="currentColor"/><circle cx="19" cy="12" r="1.8" fill="currentColor"/>'
  };
  function svg(name) {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + (ICONS[name] || '') + '</svg>';
  }
  function fmtSpeed(r) { return String(r).replace('.', ',') + '×'; }
  function ctrlIndex(id) { var cs = controls(); for (var i = 0; i < cs.length; i++) if (cs[i].id === id) return i; return 0; }
  function seekBy(step) {
    var d = backend.duration(), p = Math.max(0, Math.min(d ? d - 3 : 1e9, backend.time() + step));
    backend.seek(p); setTimeout(onTick, 300);
  }
  // Sous-titres oui / non : une seule piste → activée directement ; plusieurs → choix ; aucune → message
  function toggleSubs() {
    if (subsOn) { subsOn = false; backend.setTrack('text', -1); q('.player-subs').textContent = ''; return; }
    var tx = backend.tracks().text;
    if (!tx.length) { IPTV.ui.toast(t('player.noSubs')); return; }
    if (tx.length > 1) { openPanel('text'); return; }
    subsOn = true; backend.setTrack('text', tx[0].index);
  }

  function showOsd(ms) {
    var o = q('.player-osd');
    o.innerHTML = '';
    osdHtml().forEach(function (r) { o.appendChild(r); });
    o.classList.add('show');
    clearTimeout(hideTimer);
    if (ms !== 0) hideTimer = setTimeout(hideOsd, ms || 5000);
  }
  function hideOsd() { q('.player-osd').classList.remove('show'); if (S) { S.ctrl = -1; S.onBar = false; S.qMode = false; } }
  function osdVisible() { return q('.player-osd').classList.contains('show'); }

  /* ---------- Panneau d'options (pistes, sous-titres, format) ---------- */
  function openPanel(kind) {
    var p = q('.player-panel'), tr = backend.tracks(), items = [], title;
    if (kind === 'menu') {
      // Menu Options (appui long sur OK) : mêmes actions que les touches de couleur
      title = t('player.options');
      items = [
        { label: t('player.audio') + '…', keep: true, run: function () { openPanel('audio'); } },
        { label: t('player.subs') + '…', keep: true, run: function () { openPanel('text'); } },
        S.variant ? { label: t('player.quality') + '…', keep: true, run: function () { openPanel('quality'); } }
          : { label: t('player.aspect') + '…', keep: true, run: function () { openPanel('aspect'); } },
        isLive() ? { label: t('player.prevChannel'), keep: true, run: function () { previousChannel(); } }
          : { label: t('btn.markSeen'), keep: true, run: function () { markSeen(); } }
      ];
      items.push({ label: (sleepAt ? t('player.sleepLeft', { m: sleepLeftMin() }) : t('player.sleep')) + '…', keep: true, run: function () { openPanel('sleep'); } });
      // Épisode : changer d'épisode, revenir à la fiche de la série
      if (S.item.seriesId) {
        if (S.list && S.list.length > 1) items.push({ label: t('player.episodes') + '…', keep: true, run: function () { openPanel('episodes'); } });
        items.push({ label: t('player.seriesPage'), keep: true, run: function () { openSeriesPage(); } });
      }
    } else if (kind === 'episodes') {
      title = t('player.episodes');
      items = S.list.map(function (ep, i) {
        var code = IPTV.ui.epCode ? IPTV.ui.epCode(ep) : '';
        var st = IPTV.watch.status(ep.id);
        return { label: (st === 'done' ? '✓ ' : '') + code + (ep.name && ep.name.indexOf(code) < 0 ? ' · ' + ep.name : ''),
          active: i === S.index, keep: true, run: function () { if (i !== S.index) playIndex(i); } };
      });
    } else if (kind === 'sleep') {
      title = t('player.sleep');
      items = [0, 10, 20, 30, 45, 60, 90, 120].map(function (m) {
        return { label: m ? fmtDur(m) : t('player.sleepOff'), active: m ? (sleepAt && Math.abs(sleepLeftMin() - m) < 1) : !sleepAt, run: function () { setSleep(m); } };
      });
    } else if (kind === 'speed') {
      title = t('player.speed');
      items = backend.speeds().map(function (r) {
        return { label: fmtSpeed(r), active: r === curSpeed, run: function () {
          if (backend.setSpeed(r)) curSpeed = r; else IPTV.ui.toast(t('player.speedNo'));
        } };
      });
    } else if (kind === 'audio') {
      title = t('player.audio');
      items = tr.audio.map(function (a) { return { label: a.label, active: a.active, run: function () { backend.setTrack('audio', a.index); } }; });
    } else if (kind === 'text') {
      title = t('player.subs');
      items = [{ label: t('player.subsOff'), active: !tr.text.some(function (x) { return x.active; }), run: function () { subsOn = false; backend.setTrack('text', -1); q('.player-subs').textContent = ''; } }]
        .concat(tr.text.map(function (s) { return { label: s.label, active: s.active, run: function () { subsOn = true; backend.setTrack('text', s.index); } }; }));
    } else if (kind === 'quality') {
      // Versions de la chaîne (la meilleure d'abord) ; le choix est mémorisé pour cette chaîne
      title = t('player.quality');
      var it0 = S.item;
      items = it0.variants.map(function (v) {
        return { label: v._label, active: v === S.variant, run: function () {
          IPTV.channels.choose(it0, v._label);
          if (v !== S.variant) { S.tried = {}; start(it0, 0, v); }
        } };
      });
      items.push({ label: t('player.aspect') + '…', active: false, keep: true, run: function () { openPanel('aspect'); } });
    } else {
      title = t('player.aspect');
      var cur = settings().aspect || 'auto';
      items = ['auto', 'fit', 'full', 'zoom'].map(function (m) {
        return { label: t('player.aspect.' + m), active: m === cur, run: function () {
          backend.aspect(m); var s = settings(); s.aspect = m; IPTV.store.set('settings', s);
        } };
      });
    }
    if (!items.length) items = [{ label: t('player.noTracks'), active: true, run: function () {} }];
    p.innerHTML = '';
    p.setAttribute('data-scroll-y', ''); // longue liste (épisodes) : défile avec le focus
    p.scrollTop = 0;
    p.appendChild(el('div.panel-title', { text: title }));
    var btns = items.map(function (it) {
      var b = el('div.panel-item' + (it.active ? '.active' : ''), { 'data-focus': true, text: it.label });
      b.addEventListener('click', function () {
        if (it.keep) { closePanel(); it.run(); return; } // ouvre un autre panneau
        it.run(); closePanel(); IPTV.ui.toast(title + ' : ' + it.label);
        if (S && osdVisible()) showOsd(backend.paused() ? 0 : 8000); // libellés de la barre à jour (vitesse, sous-titres)
      });
      p.appendChild(b);
      return b;
    });
    p.classList.add('show');
    S.panel = true;
    var act = btns.filter(function (b) { return b.classList.contains('active'); })[0] || btns[0];
    IPTV.nav.focus(act);
  }
  function closePanel() {
    q('.player-panel').classList.remove('show');
    if (S) S.panel = false;
    var f = root.querySelector('.focused');
    if (f) f.classList.remove('focused');
  }

  /* ---------- Épisode suivant ---------- */
  function hasNext() { return S && !isLive() && S.list && S.index + 1 < S.list.length; }

  function startCountdown() {
    if (!hasNext() || S.countdown) return;
    var n = 10, box = q('.player-next');
    S.countdown = true;
    var nextIt = S.list[S.index + 1];
    function render() {
      box.innerHTML = '';
      box.appendChild(el('div.next-title', { text: t('player.next', { s: n }) }));
      box.appendChild(el('div.next-name', { text: 'S' + util.pad(nextIt.season || 0) + 'E' + util.pad(nextIt.episode || 0) + ' · ' + (nextIt.name || '') }));
      box.appendChild(el('div.next-hint', {}, [el('span.next-btn', { text: 'OK : ' + t('btn.play') }), el('span.next-btn', { text: t('btn.back') + ' : ' + t('player.nextCancel') })]));
    }
    render();
    box.classList.add('show');
    countdownTimer = setInterval(function () {
      n--;
      if (n <= 0) { cancelCountdown(); playIndex(S.index + 1); } else render();
    }, 1000);
  }
  function cancelCountdown() {
    clearInterval(countdownTimer);
    if (root) q('.player-next').classList.remove('show');
    if (S) S.countdown = false;
  }

  /* ---------- Lecture ---------- */
  function onTick() {
    if (!S || isLive() || !S.started) return;
    if (osdVisible() && !S.panel) {
      // Rafraîchit la barre de temps sans reconstruire le focus
      var pos = S.seek ? S.seek.target : backend.time(), dur = backend.duration();
      var fill = q('.osd-timeline .osd-fill'), times = root.querySelectorAll('.osd-timeline .osd-time');
      if (fill && dur) fill.style.width = (pos / dur * 100) + '%';
      var knob = q('.osd-knob');
      if (knob && dur) knob.style.left = (pos / dur * 100) + '%';
      if (times.length === 2) { times[0].textContent = util.fmtTime(pos); times[1].textContent = dur ? '-' + util.fmtTime(dur - pos) : ''; }
    }
    // Certains flux n'envoient pas « fin » : on lance le compte à rebours dans les 2 dernières secondes
    var d = backend.duration();
    if (d > 30 && d - backend.time() < 2 && hasNext() && !S.countdown) startCountdown();
  }

  // Chaîne regroupée : version à lire (choix mémorisé / qualité par défaut), versions déjà essayées en échec
  function start(item, startSec, variant, isCopy) {
    if (S.item !== item || !S.tried) { S.tried = {}; S.qSel = undefined; }
    if (!isCopy) S.copyTried = {};
    S.copyTried[item.id] = true;
    S.item = item;
    S.variant = item.variants ? (variant || IPTV.channels.pick(item)) : null;
    if (S.variant) S.tried[S.variant.id] = true;
    S.started = false;
    if (S.seek) { clearTimeout(S.seek.commitT); clearTimeout(S.seek.resumeT); clearTimeout(S.seek.thumbT); if (S.seek.thumbs) thumbs().stop(); S.seek = null; }
    S.onBar = false;
    S.qMode = false;
    S.ctrl = -1; // nouvel épisode : la barre repart fermée (ses boutons changent)
    q('.player-error').classList.remove('show');
    q('.player-subs').textContent = '';
    q('.player-spinner').classList.add('show');
    if (item.kind === 'live') {
      var last = IPTV.watch.lastChannel();
      if (last && last !== item.id && IPTV.catalog.byId(last) !== item) IPTV.watch.setPrevChannel(last);
      IPTV.watch.setLastChannel(item.id);
    }
    if (item.kind === 'episode') IPTV.newcontent.onEpisodeStarted(item.seriesId, item.season, item.id);
    var playing = S.variant;
    S.url = (playing || item).url;
    backend.open(S.url, {
      onReady: function () {
        if (!S || S.item !== item || S.variant !== playing) return;
        S.started = true;
        q('.player-spinner').classList.remove('show');
        backend.aspect(settings().aspect || 'auto');
        if (!subsOn) backend.setTrack('text', -1);
        if (curSpeed !== 1 && !isLive()) backend.setSpeed(curSpeed);
        showOsd();
      },
      onBuffering: function (b) { if (root) q('.player-spinner').classList.toggle('show', b); },
      onEnd: function () {
        if (!S) return;
        saveProgress();
        if (hasNext()) startCountdown(); else if (!isLive()) close();
      },
      onError: function (msg) {
        if (!S || S.item !== item || S.variant !== playing) return;
        // Version en panne : on essaie automatiquement une autre qualité de la même chaîne
        if (playing) {
          var other = item.variants.filter(function (v) { return !S.tried[v.id]; })[0];
          if (other) {
            IPTV.ui.toast(t('player.qualityFallback', { from: playing._label, to: other._label }), 4000);
            S.qSel = undefined; // la sélection suit la version en cours
            start(item, 0, other);
            return;
          }
        }
        // Film / épisode en panne chez le fournisseur : on essaie une autre copie (ex. « FR » → « MULTI »)
        otherCopy(item).then(function (copy) {
          if (!S || S.item !== item) return;
          if (copy) {
            IPTV.ui.toast(t('player.copyFallback'), 4000);
            start(copy, startSec || 0, null, true);
            return;
          }
          q('.player-spinner').classList.remove('show');
          var e = q('.player-error');
          // Fichier vide / pas une vidéo chez le fournisseur (ExoPlayer, AVPlay) : message clair plutôt que le code
          e.textContent = /PARSING_CONTAINER|UNSUPPORTED_CONTAINER|NOT_SUPPORTED_FORMAT|UnrecognizedInputFormat/i.test(String(msg)) ? t('player.providerEmpty') : t('player.error', { msg: msg });
          e.classList.add('show');
        });
      },
      onSubtitle: function (text) { if (root) q('.player-subs').innerHTML = String(text || '').replace(/</g, '&lt;').replace(/\n/g, '<br>'); }
    }, startSec || 0);
    showOsd(0);
  }

  // Autre copie pas encore essayée : même film, ou même épisode (saison, numéro) d'une autre copie de la série
  function otherCopy(item) {
    var C = IPTV.catalog, tried = S.copyTried || {};
    if (item.kind === 'movie') return Promise.resolve(C.copies(item).filter(function (x) { return !tried[x.id]; })[0] || null);
    if (item.kind !== 'episode') return Promise.resolve(null);
    var series = C.copies(C.byId(item.seriesId));
    function next(i) {
      if (i >= series.length) return Promise.resolve(null);
      return C.seriesInfo(series[i].id).then(function (info) {
        var found = null;
        (info.seasons || []).forEach(function (se) {
          (se.episodes || []).forEach(function (e) {
            if (!found && !tried[e.id] && +e.season === +item.season && +e.episode === +item.episode) found = e;
          });
        });
        return found || next(i + 1);
      }, function () { return next(i + 1); });
    }
    return next(0);
  }

  function playIndex(i) {
    if (!S.list || i < 0 || i >= S.list.length) return;
    saveProgress();
    cancelCountdown();
    S.index = i;
    var it = S.list[i];
    start(it, isLive() ? 0 : IPTV.watch.resumePos(it.id));
  }

  // Quitte la lecture et ouvre la fiche de la série (saisons, épisodes)
  function openSeriesPage() {
    var sid = S && S.item && S.item.seriesId;
    close();
    if (sid) IPTV.ui.show('detail', { id: sid });
  }

  /* ---------- Marquer comme vu (touche BLEUE, film/épisode) ---------- */
  function markSeen() {
    var it = S.item, dur = backend.duration() || it.dur || 0;
    if (dur > 0) IPTV.watch.setProgress(it.id, dur, dur);
    IPTV.watch.mark(it.id, true, { kind: it.kind, seriesId: it.seriesId, season: it.season, episode: it.episode, name: it.name });
    IPTV.ui.toast(t('toast.markedSeen'));
    // Épisode : on propose directement le suivant ; film : on quitte
    if (hasNext()) { backend.pause(); startCountdown(); } else close();
  }

  /* ---------- Zapping ---------- */
  function zap(delta) {
    if (!S.list || !S.list.length) return;
    var i = (S.index + delta + S.list.length) % S.list.length;
    playIndex(i);
  }
  function numberInput(d) {
    var box = q('.player-num');
    S.num = (S.num || '') + d;
    box.textContent = S.num;
    box.classList.add('show');
    clearTimeout(numTimer);
    numTimer = setTimeout(function () {
      var n = parseInt(S.num, 10);
      S.num = '';
      box.classList.remove('show');
      for (var i = 0; i < S.list.length; i++) if (S.list[i].num === n) { playIndex(i); return; }
      IPTV.ui.toast(t('player.noChannel', { n: n }));
    }, S.num.length >= 3 ? 300 : 1800);
  }
  function previousChannel() {
    var prev = IPTV.watch.prevChannel();
    // L'id mémorisé peut être celui d'une version : byId renvoie la chaîne affichée (groupe)
    var it = prev && IPTV.catalog.byId(prev);
    if (!it) return;
    var i = S.list.indexOf(it);
    if (i < 0) { S.list.push(it); i = S.list.length - 1; }
    playIndex(i);
  }

  /* ---------- Qualité en direct (rangée de l'OSD) ----------
   * OK ouvre le choix (même si le bandeau est déjà affiché après un zapping) ; pendant le choix,
   * ◀ ▶ changent de qualité et ▲ ▼ ne zappent plus ; OK valide, Retour annule. */
  function qualityKey(code) {
    var K = IPTV.nav.KEYS, vs = S.item.variants;
    if (!S.qMode || !osdVisible()) { S.qMode = true; S.qSel = vs.indexOf(S.variant); showOsd(8000); return; }
    if (code === K.LEFT || code === K.RIGHT) {
      S.qSel = Math.max(0, Math.min(vs.length - 1, S.qSel + (code === K.RIGHT ? 1 : -1)));
      showOsd(8000);
      return;
    }
    var v = vs[S.qSel];
    if (!v || v === S.variant) { hideOsd(); return; }
    IPTV.channels.choose(S.item, v._label); // mémorisé pour cette chaîne
    S.tried = {};
    IPTV.ui.toast(t('player.quality') + ' : ' + v._label);
    start(S.item, 0, v);
  }

  /* ---------- Touches ---------- */
  function onKey(code, e) {
    var K = IPTV.nav.KEYS;
    if (S.panel) {
      if (code === K.BACK) { closePanel(); return true; }
      return false; // flèches/OK gérés par la navigation spatiale
    }
    if (sleepWarned && code === K.ENTER) { setSleep(0); IPTV.ui.toast(t('player.sleepCancel')); return true; }
    if (S.countdown) {
      if (code === K.ENTER) { cancelCountdown(); playIndex(S.index + 1); return true; }
      if (code === K.BACK) { cancelCountdown(); if (backend.duration() - backend.time() < 3) close(); return true; }
    }
    // OK : action au relâchement (court) ; appui long = menu Options (télécommandes sans touches de couleur)
    if (code === K.ENTER) {
      if (e && e.repeat) return true;
      if (!S.okTimer) {
        S.okLong = false;
        S.okTimer = setTimeout(function () {
          if (!S) return;
          S.okTimer = null; S.okLong = true;
          openPanel('menu');
        }, IPTV.nav.longPress.ms);
      }
      return true;
    }
    if (code === K.RED) { openPanel('audio'); return true; }
    if (code === K.GREEN) { openPanel('text'); return true; }
    if (code === K.YELLOW) { openPanel(S.variant ? 'quality' : 'aspect'); return true; }
    if (code === K.INFO) { osdVisible() ? hideOsd() : showOsd(); return true; }
    if (code === K.STOP) { close(); return true; }
    if (isLive()) {
      if (S.qMode && osdVisible()) {
        if (code === K.LEFT || code === K.RIGHT) { qualityKey(code); return true; }
        if (code === K.UP || code === K.DOWN) { showOsd(8000); return true; }
      }
      if (code === K.CH_UP || code === K.UP) { zap(1); return true; }
      if (code === K.CH_DOWN || code === K.DOWN) { zap(-1); return true; }
      if (code === K.BLUE || code === K.PRECH) { previousChannel(); return true; }
      if (code >= 48 && code <= 57) { numberInput(String(code - 48)); return true; }
      // Direct : ◀ ▶ = volume (qualité : appui long sur OK → menu Options)
      if (code === K.LEFT || code === K.RIGHT) { volumeStep(code === K.RIGHT ? 1 : -1); return true; }
    } else {
      /* Façon Prime Video. Bandeau caché : ▲ ▼ = volume, ◀ ▶ = ouvre la barre de progression et avance / recule.
       * Bandeau affiché : zone « barre » (◀ ▶ déplacent le curseur, ▼ vers les boutons) ou zone « boutons »
       * (◀ ▶ changent de bouton, ▲ remonte sur la barre). */
      var shown = osdVisible();
      if (shown && S.ctrl >= 0) {
        var n = controls().length;
        if (code === K.LEFT || code === K.RIGHT) { S.ctrl = (S.ctrl + (code === K.RIGHT ? 1 : n - 1)) % n; showOsd(8000); return true; }
        if (code === K.UP) { S.ctrl = -1; S.onBar = true; showOsd(8000); return true; }
        if (code === K.DOWN) { showOsd(8000); return true; }
      }
      if (code === K.RIGHT || code === K.FF || code === K.LEFT || code === K.RW) {
        S.onBar = true; S.ctrl = -1;
        seekBarStep(code === K.RIGHT || code === K.FF ? 1 : -1);
        return true;
      }
      if (shown && S.onBar) {
        if (code === K.DOWN) { if (S.seek) seekCommit(false); S.onBar = false; S.ctrl = ctrlIndex('play'); showOsd(8000); return true; }
        if (code === K.UP) { showOsd(8000); return true; }
      }
      if (!shown && (code === K.UP || code === K.DOWN)) { volumeStep(code === K.UP ? 1 : -1); return true; }
      if (code === K.PLAYPAUSE || code === K.PLAY || code === K.PAUSE) {
        if (code === K.PLAY) backend.play();
        else if (code === K.PAUSE) backend.pause();
        else togglePause();
        saveProgress();
        showOsd(backend.paused() ? 0 : 3000);
        return true;
      }
      if (code === K.BLUE) { markSeen(); return true; }
      if (code === K.CH_UP && hasNext()) { playIndex(S.index + 1); return true; }
      if (code === K.CH_DOWN && S.list && S.index > 0) { playIndex(S.index - 1); return true; }
    }
    if (code === K.BACK) {
      if (S.seek) { seekCancel(); return true; } // annule le déplacement sur la barre
      if (osdVisible()) { hideOsd(); return true; }
      close(); return true;
    }
    return true; // le lecteur capture toutes les touches
  }

  /* ---------- Barre de progression (façon Prime Video) ----------
   * ◀ ▶ déplacent un curseur ; appuis rapprochés ou touche maintenue = sauts de plus en plus grands
   * (10 s, 30 s, 1 min, 2 min, 5 min). La vidéo se met en pause ; 0,7 s sans appui : un seul chargement à
   * l'endroit visé, son image s'affiche ; reprise 3 s plus tard, ou tout de suite avec OK.
   * Une seule connexion à la fois (comptes IPTV) : pas de miniatures séparées. */
  var SEEK_STEPS = [10, 10, 10, 30, 30, 60, 60, 120, 120, 300];
  // Miniatures (coquille Android) : le lecteur lâche sa connexion pendant la recherche, les images sont lues une à une
  // Désactivé (06/12/2026) : chez ce fournisseur, une image met 10 à 17 s à sortir (pas de planche de miniatures,
  // une seule connexion) ; sans affichage instantané la fonction n'a pas d'intérêt. Code gardé pour un autre fournisseur.
  var THUMBS_ON = false;
  function thumbs() { return THUMBS_ON && window.webapis && webapis.avplay && webapis.avplay.thumbs; }
  var thumbSeq = 0;
  window.__avthumb = function (id, data) {
    var k = S && S.seek;
    if (!k || !k.thumbs || id !== k.thumbId || !data) return;
    k.img = data;
    var im = q('.osd-bubble img');
    if (im) { im.src = data; im.classList.add('ok'); }
  };
  function seekBarStep(dir) {
    var now = Date.now(), k = S.seek, TH = thumbs();
    if (!k) {
      k = S.seek = { from: backend.time(), target: backend.time(), wasPaused: backend.paused(), n: 0, last: 0, dir: dir, thumbs: !!(TH && S.url) };
      if (k.thumbs) { TH.hold(); TH.start(S.url); } else backend.pause();
    }
    clearTimeout(k.commitT); clearTimeout(k.resumeT); clearTimeout(k.thumbT);
    k.n = (now - k.last < 600 && k.dir === dir) ? k.n + 1 : 0;
    k.last = now; k.dir = dir;
    var d = backend.duration();
    k.target = Math.max(0, Math.min(d ? d - 3 : 1e9, k.target + dir * SEEK_STEPS[Math.min(k.n, SEEK_STEPS.length - 1)]));
    showOsd(0);
    if (k.thumbs) {
      // Image demandée dès qu'on s'arrête un instant ; lecture à cet endroit avec OK (ou seule après 6 s)
      k.thumbT = setTimeout(function () { k.thumbId = ++thumbSeq; thumbs().get(k.target, k.thumbId); }, 250);
      // Reprise seule si rien ne bouge pendant 20 s (le temps que l'image arrive) ; OK reprend tout de suite
      k.commitT = setTimeout(function () { seekCommit(true); }, 20000);
    } else k.commitT = setTimeout(function () { seekCommit(false); }, 700);
  }
  function seekCommit(playNow) {
    var k = S && S.seek;
    if (!k) return;
    clearTimeout(k.commitT); clearTimeout(k.resumeT); clearTimeout(k.thumbT);
    if (k.thumbs) {
      S.seek = null;
      thumbs().stop(); thumbs().resume(k.target);
      if (k.wasPaused && !playNow) backend.pause();
      setTimeout(saveProgress, 2000);
      showOsd(4000);
      return;
    }
    if (Math.abs(backend.time() - k.target) > 1) backend.seek(k.target);
    function resume() {
      if (!S || S.seek !== k) return;
      S.seek = null;
      if (!k.wasPaused || playNow) backend.play();
      saveProgress();
      showOsd(6000);
    }
    if (playNow) resume(); else { showOsd(0); k.resumeT = setTimeout(resume, 3000); }
  }
  function seekCancel() {
    var k = S && S.seek;
    if (!k) return;
    clearTimeout(k.commitT); clearTimeout(k.resumeT); clearTimeout(k.thumbT);
    S.seek = null;
    if (k.thumbs) { thumbs().stop(); thumbs().resume(k.from); if (k.wasPaused) backend.pause(); showOsd(4000); return; }
    if (Math.abs(backend.time() - k.from) > 1) backend.seek(k.from);
    if (!k.wasPaused) backend.play();
    showOsd(4000);
  }

  /* ---------- Volume (▲ ▼) : coquille Android (Chromecast), TV Samsung, sinon la vidéo du banc ---------- */
  var volTimer = null;
  function volumeStep(dir) {
    var lvl = null;
    try {
      if (window.AndroidApp && AndroidApp.volume) lvl = AndroidApp.volume(dir);
      else if (window.tizen && tizen.tvaudiocontrol) {
        if (dir > 0) tizen.tvaudiocontrol.setVolumeUp(); else tizen.tvaudiocontrol.setVolumeDown();
        lvl = tizen.tvaudiocontrol.getVolume();
      } else {
        var v = document.querySelector('#av-video');
        if (v) { v.volume = Math.max(0, Math.min(1, Math.round(v.volume * 100 + dir * 5) / 100)); lvl = Math.round(v.volume * 100); }
      }
    } catch (e) { console.warn('[player] volume', e); }
    var box = q('.player-vol');
    if (lvl === null || lvl < 0) { IPTV.ui.toast(t('player.volRemote')); return; }
    box.innerHTML = '';
    box.appendChild(el('div.vol-icon', { text: lvl === 0 ? '🔇' : '🔊' }));
    box.appendChild(el('div.vol-bar', {}, el('div.vol-fill', { style: { height: lvl + '%' } })));
    box.appendChild(el('div.vol-num', { text: String(lvl) }));
    box.classList.add('show');
    clearTimeout(volTimer);
    volTimer = setTimeout(function () { if (root) box.classList.remove('show'); }, 1800);
  }

  function togglePause() { if (backend.paused()) backend.play(); else backend.pause(); }

  // Relâchement de OK : action courte (pause / bandeau / qualité) si l'appui long n'a pas ouvert le menu
  function onOkUp() {
    var K = IPTV.nav.KEYS;
    if (S.okTimer) {
      clearTimeout(S.okTimer); S.okTimer = null;
      if (S.panel) return false;
      if (isLive()) { if (S.variant) qualityKey(K.ENTER); else showOsd(); }
      else if (S.seek) seekCommit(true); // barre : OK = lecture à l'endroit choisi
      else if (S.ctrl >= 0 && osdVisible()) {
        // Bouton choisi dans la barre
        controls()[S.ctrl].run();
        if (S && !S.panel) showOsd(backend.paused() ? 0 : 8000);
      } else if (osdVisible() && S.onBar) {
        // OK sur la barre sans déplacement : pause / lecture
        togglePause(); saveProgress();
        showOsd(backend.paused() ? 0 : 6000);
      } else {
        // Bandeau caché : OK l'affiche, curseur sur la barre de progression
        S.onBar = true; S.ctrl = -1;
        showOsd(6000);
      }
      return true;
    }
    if (S.okLong) { S.okLong = false; return true; } // relâchement après l'ouverture du menu
    return false; // panneau ouvert : la navigation active l'élément
  }

  function close() {
    if (!S) return;
    clearTimeout(S.okTimer);
    if (S.seek && S.seek.thumbs) thumbs().stop();
    saveProgress();
    cancelCountdown();
    if (curSpeed !== 1) { backend.setSpeed(1); curSpeed = 1; } // vitesse normale au prochain lancement
    clearInterval(saveTimer); clearInterval(tickTimer); clearTimeout(hideTimer); clearTimeout(numTimer);
    backend.close();
    var item = S.item;
    S = null;
    root.classList.remove('show');
    document.body.classList.remove('playing');
    closePanel();
    hideOsd();
    if (layer) { IPTV.nav.pop(); layer = null; }
    IPTV.bus.emit('player:closed', item);
  }

  var player = {};

  /**
   * Lance la lecture.
   * opts.list  : liste pour zapping (chaînes) ou enchaînement (épisodes) ; opts.index : position de item dans la liste.
   * opts.resume: position en secondes (défaut : reprise automatique depuis l'historique ; 0 pour forcer le début).
   * opts.seriesName : titre de la série (affichage épisodes).
   */
  player.play = function (item, opts) {
    opts = opts || {};
    ensureMounted();
    if (S) { saveProgress(); cancelCountdown(); }
    var list = opts.list || [item];
    var index = opts.index !== undefined ? opts.index : list.map(function (x) { return x.id; }).indexOf(item.id);
    if (index < 0) { list = [item]; index = 0; }
    S = { item: item, list: list, index: index, seriesName: opts.seriesName || '', ctrl: -1 };
    root.classList.add('show');
    document.body.classList.add('playing');
    if (!layer) {
      layer = { root: root, onKey: function (code, e) { return S ? onKey(code, e) : false; }, onKeyUp: function (code) { return S ? onOkUp() : false; },
        onBack: function () { return S ? onKey(IPTV.nav.KEYS.BACK) : false; } };
      IPTV.nav.push(layer);
    }
    var resume = opts.resume !== undefined ? opts.resume : (item.kind === 'live' ? 0 : IPTV.watch.resumePos(item.id));
    start(item, resume);
    clearInterval(saveTimer); clearInterval(tickTimer);
    saveTimer = setInterval(saveProgress, 10000);
    tickTimer = setInterval(onTick, 1000);
  };

  player.stop = close;
  player.isOpen = function () { return !!S; };
  player.current = function () { return S ? S.item : null; };

  IPTV.player = player;
})(window.IPTV);
