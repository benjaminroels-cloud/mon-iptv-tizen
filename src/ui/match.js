(function (IPTV) {
  'use strict';
  /*
   * Club de foot favori — interface : tuile « Mon club », carte « Match du jour », fiche du match, sélecteur de club.
   * Seuls transform et opacity sont animés (pastille EN DIRECT, shimmer) ; animations coupées par .anim-off (Paramètres → Noël et animations).
   */
  var el = IPTV.util.el, ui = IPTV.ui, bus = IPTV.bus, F = IPTV.football;
  function t(k, v) { return IPTV.i18n.t(k, v); }

  function logo(team, cls) {
    var box = el('div.' + cls);
    var img = el('img', { src: F.teamLogo(team, cls === 'mt-logo' ? 96 : 160), alt: '', decoding: 'async' });
    img.addEventListener('error', function () { img.style.display = 'none'; box.textContent = (team.short || team.name || '?').slice(0, 3).toUpperCase(); });
    box.appendChild(img);
    return box;
  }
  // Nom affiché : français pour les équipes nationales connues, sinon nom court ESPN
  function tname(tm) { return (IPTV.footballConfig.nationsFr || {})[tm.id] || tm.short || tm.name; }
  function liveBadge() { return el('div.m-live', {}, [el('span.m-live-dot'), el('span', { text: t('match.live') })]); }
  function scoreText(m) { return m.hs === null || m.as === null ? '' : m.hs + ' - ' + m.as; }

  // Libellé de la chaîne sous la tuile
  function chanLine(m) {
    var c = F.channel(m);
    if (c && c.channel) return '▶ ' + c.label;
    if (c && c.label) return c.label; // diffuseur connu, chaîne non trouvée dans la playlist
    return '';
  }

  function fillTile(card, item) {
    var m = item._m, now = Date.now(), ph = F.phase(m, now);
    var top = el('div.mt-top', {}, [el('span.mt-comp', { text: F.competition(m) })]);
    var mid = [logo(m.home, 'mt-logo'), null, logo(m.away, 'mt-logo')];
    var when = '';
    if (ph === 'in') { top.appendChild(liveBadge()); mid[1] = el('div.mt-score', { text: scoreText(m) || '0 - 0' }); when = m.clock && now - F.cachedAt(item._club) < 5 * F.MIN ? m.clock : ''; }
    else if (ph === 'post') { top.appendChild(el('div.m-tag', { text: t('match.finished') })); mid[1] = el('div.mt-score', { text: scoreText(m) }); when = F.when(m.t, now); }
    else if (ph === 'pp') { top.appendChild(el('div.m-tag.pp', { text: t('match.postponed') })); mid[1] = el('div.mt-vs', { text: 'VS' }); when = ''; }
    else { mid[1] = el('div.mt-vs', { text: 'VS' }); when = F.when(m.t, now); }
    card._ph = ph;
    var teams = el('div.mt-teams', {}, mid);
    var names = el('div.mt-names', {}, [el('span', { text: tname(m.home) }), el('span', { text: tname(m.away) })]);
    card.querySelector('.poster-img').textContent = '';
    card.querySelector('.poster-img').appendChild(el('div.mt-body', {}, [top, teams, names,
      el('div.mt-where', { text: t(String(m.home.id) === String(item._club) ? 'match.home' : 'match.away') }), el('div.mt-when', { text: when })]));
    card.querySelector('.poster-title').textContent = chanLine(m);
  }

  /** Tuile d'un match de la rangée « Mon club » */
  ui.matchTile = function (item) {
    var card = el('div.poster.poster-match', { 'data-focus': '', 'data-item-id': item.id }, [
      el('div.poster-img'), el('div.poster-title')
    ]);
    card._item = item;
    card._opts = {};
    if (item.skeleton) {
      card.removeAttribute('data-focus'); card.removeAttribute('data-item-id');
      card.classList.add('skel');
      return card;
    }
    if (item.kind === 'matchcard') return matchCard(card, item);
    fillTile(card, item);
    function onCh() {
      if (!card.isConnected) { bus.off('football:channels', onCh); return; }
      card.querySelector('.poster-title').textContent = chanLine(item._m);
    }
    bus.on('football:channels', onCh);
    return card;
  };

  // ---------- carte « Match du jour » ----------
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function fmtCount(ms) {
    var s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
    return pad(h) + ':' + pad(m) + ':' + pad(s % 60);
  }

  function matchCard(card, item) {
    card.classList.remove('poster-match'); card.classList.add('poster-matchcard');
    var m = item._m, now = Date.now(), ph = F.phase(m, now);
    var head = el('div.mt-top', {}, [el('span.mc-day', { text: t('match.today') }), el('span.mt-comp', { text: F.competition(m) })]);
    var mid;
    var count = el('div.mc-count');
    if (ph === 'in') { head.appendChild(liveBadge()); mid = el('div.mt-score.big', { text: scoreText(m) || '0 - 0' }); }
    else if (ph === 'post') { head.appendChild(el('div.m-tag', { text: t('match.finished') })); mid = el('div.mt-score.big', { text: scoreText(m) }); }
    else mid = el('div.mt-vs.big', { text: 'VS' });
    var teams = el('div.mt-teams.big', {}, [logo(m.home, 'mc-logo'), mid, logo(m.away, 'mc-logo')]);
    var names = el('div.mt-names.big', {}, [el('span', { text: tname(m.home) }), el('span', { text: tname(m.away) })]);
    var line = el('div.mt-when', { text: ph === 'pre' ? F.when(m.t, now) : '' });
    card.querySelector('.poster-img').appendChild(el('div.mt-body', {}, [head, teams, names, ph === 'pre' ? count : line]));
    var btn = el('div.mc-btn');
    card.replaceChild(btn, card.querySelector('.poster-title'));
    function paintBtn() {
      var c = F.channel(m);
      btn.classList.toggle('off', !(c && c.channel));
      btn.textContent = c && c.channel ? '▶ ' + t('match.watch', { ch: c.label }) : t('match.noChannel');
    }
    paintBtn();
    function onCh() { if (!card.isConnected) { bus.off('football:channels', onCh); return; } paintBtn(); }
    bus.on('football:channels', onCh);
    if (ph === 'pre') {
      var iv = setInterval(function () {
        if (!card.isConnected) { if (card._seen) clearInterval(iv); return; }
        card._seen = true;
        var left = m.t - Date.now();
        count.textContent = left > 0 ? t('match.countdown', { t: fmtCount(left) }) : t('match.kickoff');
      }, 1000);
      count.textContent = t('match.countdown', { t: fmtCount(m.t - now) });
    }
    return card;
  }

  // ---------- ouverture d'un match ----------
  function sheet(item, res) {
    var m = item._m, now = Date.now(), ph = F.phase(m, now);
    var rows = [];
    rows.push(el('div.ms-line', { text: F.competition(m) + ' · ' + t(String(m.home.id) === String(item._club) ? 'match.home' : 'match.away') }));
    rows.push(el('div.ms-line.b', { text: ph === 'pp' ? t('match.postponed') : F.when(m.t, now) }));
    if (ph === 'in') rows.push(el('div.ms-line', { text: t('match.live') + ' · ' + (scoreText(m) || '0 - 0') }));
    else if (ph === 'post') rows.push(el('div.ms-line', { text: t('match.finished') + ' · ' + scoreText(m) }));
    if (m.venue) rows.push(el('div.ms-line.dim', { text: t('match.venue', { v: m.venue }) }));
    var chLine;
    if (res && res.channel) chLine = t('match.plannedOn', { ch: res.label });
    else chLine = t('match.noChannel') + (res && res.label ? ' — ' + t('match.broadcaster', { ch: res.label }) : '');
    rows.push(el('div.ms-line.ch' + (res && res.channel ? '' : '.off'), { text: chLine }));
    var teams = el('div.ms-teams', {}, [logo(m.home, 'mc-logo'), el('div.mt-vs', { text: ph === 'pre' || ph === 'pp' ? 'VS' : scoreText(m) }), logo(m.away, 'mc-logo')]);
    var buttons = [{ label: t('match.close'), value: null }];
    if (!(res && res.channel) && ph !== 'pp') buttons.push({ label: t('match.guide', { time: F.clock(m.t) }), value: 'guide', primary: true });
    if (res && res.channel) buttons.push({ label: t('match.watch', { ch: res.label }), value: 'watch', primary: true });
    return ui.popup({ title: tname(m.home) + ' – ' + tname(m.away), body: el('div.ms-body', {}, [teams].concat(rows)), buttons: buttons }).then(function (v) {
      if (v === 'watch' && res.channel) IPTV.player.play(res.channel, { list: [res.channel] });
      else if (v === 'guide') ui.show('guide', { at: m.t });
    });
  }

  function chooser(item, res) {
    var m = item._m;
    var list = res.cands.map(function (c) { return { label: c.name, sub: res.label, image: c.logo || undefined, value: c.id }; });
    list.push({ label: t('match.guide', { time: F.clock(m.t) }), value: '__guide' });
    ui.popup({ title: t('match.pickChannel'), list: list }).then(function (v) {
      if (v === null) return;
      if (v === '__guide') { ui.show('guide', { at: m.t }); return; }
      var ch = res.cands.filter(function (c) { return c.id === v; })[0];
      if (ch) { F.rememberChannel(m, ch.id); IPTV.player.play(ch, { list: [ch] }); } // retenue pour les prochains matchs de cette compétition
    });
  }

  /**
   * Clic sur un match : en cours ou < 30 min (ou carte « Match du jour ») → chaîne directement ; sinon fiche.
   * La chaîne vient de la playlist entière (pas du filtre Enfant) mais seule cette chaîne est lancée : rien d'autre n'est débloqué.
   */
  ui.openMatch = function (item) {
    if (!item || item.skeleton || !item._m) return;
    var m = item._m, now = Date.now(), ph = F.phase(m, now);
    var res = F.channelNow(m, item._club);
    var direct = item.kind === 'matchcard' || ph === 'in' || (ph === 'pre' && m.t - now <= F.SOON);
    if (direct && res && res.channel) { IPTV.player.play(res.channel, { list: [res.channel] }); return; }
    // Plusieurs chaînes du diffuseur possibles : courte liste à choisir (ni lancement au hasard, ni écran vide)
    if (direct && res && res.cands && res.cands.length > 1) { chooser(item, res); return; }
    sheet(item, res);
  };

  // ---------- sélecteur de club ----------
  /** Résout { club: id|null } ou undefined (annulé) */
  ui.pickClub = function (cur, q, nation) {
    q = q || '';
    var found = F.search(q, nation), items = [];
    if (!q && cur) found.sort(function (a, b) { return (String(b.id) === String(cur)) - (String(a.id) === String(cur)); }); // le club actuel en premier
    var list = found.slice(0, nation ? 100 : 60);
    items.push({ label: q ? t('club.searchHint', { q: q }) : t('club.search'), value: '__search' });
    items.push({ label: t('club.none'), value: '__none' });
    list.forEach(function (c) {
      items.push({ label: c.name, sub: c.league + (String(c.id) === String(cur) ? '  ✓' : ''), image: F.logo(c.id, 96), value: c.id });
    });
    if (!list.length) items.push({ label: t('club.empty'), value: '__search' });
    return ui.popup({ title: t(nation ? 'club.labelNation' : 'club.pick'), list: items }).then(function (v) {
      if (v === null) return undefined;
      if (v === '__search') {
        return ui.keyboard(q, { title: t('club.search') }).then(function (s) { return ui.pickClub(cur, s === null ? q : String(s).trim(), nation); });
      }
      if (v === '__none') return { club: null };
      return { club: String(v) };
    });
  };

  ui.clubName = function (id) { var c = id && F.club(id); return c ? c.name : t('club.none'); };
})(window.IPTV);
