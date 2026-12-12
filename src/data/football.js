(function (IPTV) {
  'use strict';
  /*
   * Club de foot favori du profil : calendrier (ESPN, public, sans clé), cache, phase d'un match, chaîne qui le diffuse.
   * - Données : /teams/{id}/schedule?fixture=true (à venir, toutes compétitions) + /schedule (résultats récents, seulement autour d'un match).
   *   Réduites à { id, t, lg, home, away, hs, as, st, sn } et gardées dans cache.football.<club> (reconstructible).
   * - Rafraîchissement : 6 h ; 15 min le jour d'un match ; 1 min pendant un match. Hors ligne : dernières données du cache.
   * - Heures : instants UTC affichés à l'heure de Bruxelles (Intl, repli sur l'heure locale) : heure d'été/d'hiver sans calcul à la main.
   * - Chaîne : 1) guide TV de la playlist (titre/description du programme contenant les deux équipes, au bon créneau) ;
   *   2) table compétition → diffuseur (football-config.js), seulement si une seule chaîne de la playlist correspond. Sinon : aucune.
   */
  var util = IPTV.util, store = IPTV.store, bus = IPTV.bus;
  var CFG = IPTV.footballConfig;
  var API = 'https://site.api.espn.com/apis/site/v2/sports/soccer/all/teams/';
  var TZ = 'Europe/Brussels';
  var MIN = 60000, HOUR = 3600000;
  var CARD_AFTER = 150 * MIN;   // la carte « Match du jour » disparaît 2 h 30 après le coup d'envoi
  var LIVE_MAX = 120 * MIN;     // sans nouvelle donnée, un match est supposé en cours 2 h après le coup d'envoi
  var SOON = 60 * MIN;          // le clic ouvre directement la chaîne 1 h avant le coup d'envoi

  var football = { MIN: MIN, HOUR: HOUR, CARD_AFTER: CARD_AFTER, SOON: SOON };

  // ---------- clubs ----------
  var byId = null;
  function clubIndex() {
    if (!byId) { byId = {}; (IPTV.clubs || []).concat(IPTV.nations || []).forEach(function (c) { byId[String(c[0])] = c; }); }
    return byId;
  }
  football.club = function (id) {
    var c = clubIndex()[String(id)];
    return c ? { id: String(c[0]), name: frName(c), abbr: c[2], league: c[3] } : null;
  };
  function frName(c) { return ((CFG.nationsFr || {})[String(c[0])]) || c[1]; }
  var natAbbr = null;
  function path(id) {
    if (!natAbbr) { natAbbr = {}; (IPTV.nations || []).forEach(function (c) { natAbbr[String(c[0])] = String(c[2]).toLowerCase(); }); }
    return natAbbr[String(id)] ? '/i/teamlogos/countries/500/' + natAbbr[String(id)] + '.png' : '/i/teamlogos/soccer/500/' + id + '.png';
  }
  function combine(p, px) { return 'https://a.espncdn.com/combiner/i?img=' + p + '&w=' + (px || 96) + '&h=' + (px || 96); }
  football.logo = function (id, px) { return combine(path(id), px); };
  /** Logo d'une équipe d'un match : celui donné par ESPN (équipes nationales : autre dossier), sinon déduit de l'id */
  football.teamLogo = function (team, px) { return team.logo ? combine(team.logo, px) : football.logo(team.id, px); };
  // Clubs triés (Ligue 1 et Jupiler Pro League d'abord), filtrés par une recherche
  var LEAGUE_ORDER = ['Ligue 1', 'Jupiler Pro League', 'Premier League', 'LaLiga', 'Serie A', 'Bundesliga', 'Ligue 2', 'Eredivisie', 'Liga Portugal'];
  football.search = function (q, nation) {
    q = util.norm(q || '');
    var list = (nation ? (IPTV.nations || []) : (IPTV.clubs || [])).map(function (c) { return { id: String(c[0]), name: frName(c), abbr: c[2], league: c[3] }; });
    if (q) list = list.filter(function (c) { return util.norm(c.name + ' ' + c.abbr + ' ' + c.league).indexOf(q) >= 0; });
    return list.sort(function (a, b) {
      var ia = LEAGUE_ORDER.indexOf(a.league), ib = LEAGUE_ORDER.indexOf(b.league);
      if (ia < 0) ia = 99; if (ib < 0) ib = 99;
      return ia - ib || (a.name < b.name ? -1 : 1);
    });
  };

  // ---------- heure de Bruxelles ----------
  var fmt = null;
  function parts(ms) {
    var d = new Date(ms);
    try {
      if (fmt === null) {
        fmt = (typeof Intl !== 'undefined' && Intl.DateTimeFormat)
          ? new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour12: false, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' })
          : false;
      }
      if (fmt && fmt.formatToParts) {
        var o = {};
        fmt.formatToParts(d).forEach(function (p) { if (p.type !== 'literal') o[p.type] = parseInt(p.value, 10); });
        if (o.year && o.month && o.day) return { y: o.year, m: o.month, d: o.day, h: o.hour === 24 ? 0 : o.hour, mi: o.minute };
      }
    } catch (e) { fmt = false; }
    return { y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate(), h: d.getHours(), mi: d.getMinutes() };
  }
  function dayNum(p) { return Math.round(Date.UTC(p.y, p.m - 1, p.d) / 86400000); }
  football.parts = parts;
  /** Jours entre « now » et ms, à l'heure de Bruxelles (0 = aujourd'hui, 1 = demain) */
  football.dayDiff = function (ms, now) { return dayNum(parts(ms)) - dayNum(parts(now === undefined ? Date.now() : now)); };
  football.clock = function (ms) { var p = parts(ms); return util.pad(p.h) + ':' + util.pad(p.mi); };

  var WD = ['Dim.', 'Lun.', 'Mar.', 'Mer.', 'Jeu.', 'Ven.', 'Sam.'];
  var MO = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
  /** « Aujourd'hui 21:00 », « Demain 18:00 », « Sam. 20 déc. 21:00 » */
  football.when = function (ms, now) {
    var dd = football.dayDiff(ms, now), c = football.clock(ms);
    if (dd === 0) return 'Aujourd\'hui ' + c;
    if (dd === 1) return 'Demain ' + c;
    var p = parts(ms), wd = new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay();
    return WD[wd] + ' ' + p.d + ' ' + MO[p.m - 1] + ' ' + c;
  };

  // ---------- données ----------
  function parseDate(s) {
    var m = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)/.exec(s || '');
    return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) : NaN;
  }
  function side(c) {
    var t = c.team || {}, s = c.score;
    if (s && typeof s === 'object') s = s.displayValue !== undefined ? s.displayValue : s.value;
    var n = parseInt(s, 10);
    var lg = (t.logos && t.logos[0] && t.logos[0].href) || '', k = lg.indexOf('/i/teamlogos/');
    return { team: { id: String(t.id || ''), name: t.displayName || t.name || '', short: t.shortDisplayName || '', logo: k >= 0 ? lg.slice(k) : '' }, score: isNaN(n) ? null : n };
  }
  function reduce(e) {
    var c = e && e.competitions && e.competitions[0];
    if (!c || !c.competitors) return null;
    var h = null, a = null;
    c.competitors.forEach(function (x) { if (x.homeAway === 'home') h = side(x); else if (x.homeAway === 'away') a = side(x); });
    var t = parseDate(e.date);
    if (!h || !a || isNaN(t)) return null;
    var st = (c.status && c.status.type) || {}, lg = e.league || {};
    return {
      id: String(e.id), t: t, lg: lg.slug || '', lgName: lg.name || '',
      home: h.team, away: a.team, hs: h.score, as: a.score,
      st: st.state || 'pre', sn: st.name || '', clock: st.shortDetail || '',
      venue: (c.venue && c.venue.fullName) || ''
    };
  }
  function ckey(id) { return 'cache.football.' + id; }
  function load(id) {
    var c = store.get(ckey(id));
    return c && Array.isArray(c.events) ? c : null;
  }

  var inflight = {}, retryAt = {}, loadingFlag = {};
  football.loading = function (id) { return !!loadingFlag[id]; };
  football.offline = function (id) { return !!retryAt[id]; };

  function sigOf(events) {
    return events.map(function (m) { return [m.id, m.t, m.st, m.sn, m.hs, m.as].join(':'); }).join('|');
  }

  /** Rafraîchit le calendrier du club (en arrière-plan, jamais bloquant). Résout true si les données ont changé. */
  football.refresh = function (id) {
    if (!id) return Promise.resolve(false);
    if (inflight[id]) return inflight[id];
    var cache = load(id), now = Date.now();
    var needRes = !cache || cache.events.some(function (m) { return m.t > now - 8 * HOUR && m.t < now + HOUR; });
    var base = API + id + '/schedule';
    function get(url) { return util.fetchJSON(url, 20000); }
    loadingFlag[id] = true;
    var p = Promise.all([
      get(base + '?fixture=true'),
      needRes ? get(base).then(function (j) { return j; }, function () { return null; }) : Promise.resolve(null)
    ]).then(function (rs) {
      var map = {}, list = [];
      function add(j, recentOnly) {
        ((j && j.events) || []).forEach(function (e) {
          var m = reduce(e);
          if (!m || /^tbd\b/i.test(m.home.name) || /^tbd\b/i.test(m.away.name)) return;
          if (recentOnly && m.t < now - 3 * 86400000) return;
          map[m.id] = m;
        });
      }
      add(rs[0], false);
      add(rs[1], true);
      Object.keys(map).forEach(function (k) { list.push(map[k]); });
      // Résultats indisponibles cette fois : on garde les matchs récents déjà connus
      if (!rs[1] && cache) cache.events.forEach(function (m) { if (!map[m.id] && m.t < now && m.t > now - 8 * HOUR) list.push(m); });
      list.sort(function (a, b) { return a.t - b.t; });
      var changed = !cache || sigOf(cache.events) !== sigOf(list);
      store.set(ckey(id), { at: Date.now(), events: list });
      delete retryAt[id];
      return changed;
    }, function (e) {
      console.warn('[football]', e && e.message);
      retryAt[id] = Date.now() + 5 * MIN; // réseau ou API indisponible : on garde le cache, nouvel essai dans 5 min
      return false;
    }).then(function (changed) {
      loadingFlag[id] = false; inflight[id] = null;
      bus.emit(changed ? 'football:updated' : 'football:checked');
      return changed;
    });
    inflight[id] = p;
    return p;
  };

  football.matches = function (id) { var c = id && load(id); return c ? c.events : []; };
  football.cachedAt = function (id) { var c = id && load(id); return c ? c.at : 0; };

  // ---------- phase d'un match ----------
  /** 'pp' reporté · 'cx' annulé · 'in' en cours · 'post' terminé · 'pre' à venir */
  football.phase = function (m, now) {
    now = now === undefined ? Date.now() : now;
    var sn = m.sn || '';
    if (/POSTPONED/.test(sn)) return 'pp';
    if (/CANCEL|ABANDON/.test(sn)) return 'cx';
    if (m.st === 'in') return now > m.t + 3 * HOUR ? 'post' : 'in';
    if (m.st === 'post') return 'post';
    if (now >= m.t) return now < m.t + LIVE_MAX ? 'in' : 'post'; // pas de nouvelle donnée : estimation
    return 'pre';
  };
  football.live = function (m, now) { return football.phase(m, now) === 'in'; };

  /** Prochains matchs (en cours, à venir, reportés, terminés depuis moins de 2 h 30) */
  football.upcoming = function (id, n, now) {
    now = now === undefined ? Date.now() : now;
    var out = football.matches(id).filter(function (m) {
      var ph = football.phase(m, now);
      if (ph === 'cx') return false;
      if (ph === 'pp') return m.t > now - 3 * HOUR;
      if (ph === 'post') return now < m.t + CARD_AFTER;
      return true;
    });
    return n ? out.slice(0, n) : out;
  };

  /** Match de la carte « Match du jour » : aujourd'hui (heure de Bruxelles), ou fini depuis moins de 2 h 30 */
  football.todayMatch = function (id, now) {
    now = now === undefined ? Date.now() : now;
    var best = null;
    football.matches(id).forEach(function (m) {
      var ph = football.phase(m, now);
      if (ph === 'cx' || ph === 'pp') return;
      if (ph === 'post' && now >= m.t + CARD_AFTER) return;
      if (ph === 'pre' && football.dayDiff(m.t, now) !== 0) return;
      if (!best || (ph === 'in' && football.phase(best, now) !== 'in')) best = m;
    });
    return best;
  };

  football.opponent = function (m, id) { return String(m.home.id) === String(id) ? m.away : m.home; };
  football.competition = function (m) { return (CFG.competitions && CFG.competitions[m.lg]) || m.lgName || ''; };

  // ---------- chaîne ----------
  function words(s) { return ' ' + util.norm(s).replace(/[^a-z0-9+]+/g, ' ').trim() + ' '; }
  var STRIP = { fc: 1, cf: 1, ac: 1, as: 1, aj: 1, rc: 1, sc: 1, us: 1, ss: 1, afc: 1, sv: 1, vfb: 1, vfl: 1, rcd: 1, ud: 1, cd: 1, club: 1, de: 1, the: 1, stade: 1, olympique: 1, royal: 1 };
  var TOO_GENERIC = { paris: 1, saint: 1, real: 1, united: 1, city: 1, sporting: 1, athletic: 1, inter: 1, royal: 1, standard: 1 };
  var aliasCache = {};
  /** Écritures d'une équipe dans un guide TV (normalisées) */
  football.aliases = function (team) {
    var key = team.id + ':' + team.name;
    if (aliasCache[key]) return aliasCache[key];
    var out = [];
    function add(a) { a = a.trim(); if (a.length >= 3 && !TOO_GENERIC[a] && out.indexOf(a) < 0) out.push(a); }
    [team.name, team.short].forEach(function (n) {
      var w = words(n).trim().split(' ').filter(Boolean);
      if (!w.length) return;
      add(w.join(' '));
      var s = w.slice();
      while (s.length > 1 && STRIP[s[0]]) s.shift();
      while (s.length > 1 && STRIP[s[s.length - 1]]) s.pop();
      add(s.join(' '));
    });
    ((CFG.aliases || {})[team.id] || []).forEach(add);
    if ((CFG.nationsFr || {})[team.id]) add(words(CFG.nationsFr[team.id]).trim());
    aliasCache[key] = out;
    return out;
  };
  function hasTeam(text, team) {
    var al = football.aliases(team);
    for (var i = 0; i < al.length; i++) if (text.indexOf(' ' + al[i] + ' ') >= 0) return true;
    return false;
  }

  function tableFor(m) {
    var custom = (store.get('settings', {}) || {}).footballBroadcasters;
    var table = Array.isArray(custom) && custom.length ? custom : CFG.table;
    for (var i = 0; i < table.length; i++) if ((table[i].slugs || []).indexOf(m.lg) >= 0) return table[i];
    return null;
  }
  /** Retient la chaîne choisie pour une compétition (ou l'oublie : channelId null) */
  football.rememberChannel = function (m, channelId) {
    var s = store.get('settings', {}) || {};
    s.footballPref = s.footballPref || {};
    if (channelId) s.footballPref[m.lg] = channelId; else delete s.footballPref[m.lg];
    store.set('settings', s);
    chanMap = {};
    football.warm(0);
  };
  football.broadcaster = function (m) { var r = tableFor(m); return r ? r.label : ''; };

  function chanKey(name) { return IPTV.channels && IPTV.channels._parse ? IPTV.channels._parse(name).key : util.norm(name).replace(/[^a-z0-9+]/g, ''); }
  function patKey(n) { return util.norm(n).replace(/[^a-z0-9+]/g, ''); }
  function rankOf(name) { return IPTV.channels && IPTV.channels._parse ? IPTV.channels._parse(name).rank : 2; }

  var REPLAY = /\b(replay|rediffusion|resume|magazine|best of|bande annonce)\b/;
  var MATCHWORD = /\b(match|foot|football)\b/;

  /**
   * Chaîne des matchs donnés, en un seul parcours des chaînes (appel différé : jamais pendant la navigation).
   * Retourne { matchId: { channel, how: 'epg'|'table', label, prog } } ; channel = null si introuvable (label = diffuseur connu).
   */
  football.resolve = function (clubId, matches) {
    var live = (IPTV.catalog && IPTV.catalog.live && IPTV.catalog.live()) || [];
    var epg = IPTV.epg, club = football.club(clubId);
    var out = {}, best = {};
    var info = matches.map(function (m) {
      var mine = String(m.home.id) === String(clubId) ? m.home : m.away, opp = football.opponent(m, clubId);
      return { m: m, mine: mine, opp: opp, row: tableFor(m) };
    });
    // 1) guide TV
    if (epg && epg.range) {
      live.forEach(function (ch) {
        info.forEach(function (x) {
          var m = x.m;
          var progs = epg.range(ch, m.t - 4 * HOUR, m.t + 30 * MIN);
          for (var i = 0; i < progs.length; i++) {
            var p = progs[i];
            if (p.start > m.t + 30 * MIN || p.stop < m.t + 10 * MIN) continue; // programme qui commence peu avant/après le coup d'envoi, ou déjà en cours à ce moment
            var text = words((p.title || '') + ' ' + (p.desc || ''));
            if (REPLAY.test(text)) continue;
            var score = 0;
            if (hasTeam(text, x.mine) && hasTeam(text, x.opp)) score = 3;
            else if (hasTeam(text, x.mine) && (MATCHWORD.test(text) || (/\b(direct|live)\b/.test(text) && /\b(ligue|coupe|champions|nations)\b/.test(text)))) score = 2;
            if (!score) continue;
            var gap = Math.abs(p.start - m.t), q = rankOf(ch.name);
            var cur = best[m.id];
            if (!cur || score > cur.score || (score === cur.score && (gap < cur.gap - 5 * MIN || (Math.abs(gap - cur.gap) <= 5 * MIN && q > cur.q)))) {
              best[m.id] = { score: score, gap: gap, q: q, ch: ch, prog: p };
            }
          }
        });
      });
    }
    // 2) table compétition → diffuseur
    var cands = {};
    info.forEach(function (x) {
      if (best[x.m.id] || !x.row) return;
      var keys = (x.row.names || []).map(patKey), found = [];
      live.forEach(function (ch) {
        var k = chanKey(ch.name), ok = keys.some(function (pk) { return k === pk || (k.indexOf(pk) === 0 && /^\d{1,2}$/.test(k.slice(pk.length))); });
        if (ok && found.indexOf(ch) < 0) found.push(ch);
      });
      cands[x.m.id] = found;
    });
    // 3) chaîne retenue par l'utilisateur pour cette compétition (choix fait dans la liste « Sur quelle chaîne ? »)
    var prefs = (store.get('settings', {}) || {}).footballPref || {};
    function pref(m) {
      var id = prefs[m.lg];
      if (!id) return null;
      for (var i = 0; i < live.length; i++) if (live[i].id === id) return live[i];
      return null;
    }
    info.forEach(function (x) {
      var id = x.m.id, b = best[id], label = x.row ? x.row.label : '', pc = !b && pref(x.m);
      if (b) out[id] = { channel: b.ch, how: 'epg', label: b.ch.name, prog: b.prog };
      else if (pc) out[id] = { channel: pc, how: 'pref', label: pc.name, prog: null };
      else if (cands[id] && cands[id].length === 1) out[id] = { channel: cands[id][0], how: 'table', label: cands[id][0].name, prog: null };
      else out[id] = { channel: null, how: '', label: label, prog: null, cands: (cands[id] || []).slice(0, 8) };
    });
    return out;
  };

  // Résultats mémorisés par match (calculés hors du chemin de navigation)
  var chanMap = {}, chanAt = 0, warmTimer = null;
  football.channel = function (m) { return chanMap[m.id] || null; };
  function relevant(clubId) {
    var list = football.upcoming(clubId, 3), t = football.todayMatch(clubId);
    if (t && !list.some(function (x) { return x.id === t.id; })) list.push(t);
    return list;
  }
  football.warm = function (delay) {
    clearTimeout(warmTimer);
    warmTimer = setTimeout(function () {
      var teams = football.teams();
      if (!teams.length) return;
      function sig(m) { return Object.keys(m).map(function (k) { return k + (m[k].channel ? m[k].channel.id : '-'); }).join(); }
      var before = sig(chanMap), r = {};
      teams.forEach(function (tm) {
        try { var x = football.resolve(tm.id, relevant(tm.id)); Object.keys(x).forEach(function (k) { r[k] = x[k]; }); } catch (e) { console.warn('[football] chaîne', e); }
      });
      chanMap = r; chanAt = Date.now();
      if (before !== sig(chanMap)) bus.emit('football:channels');
    }, delay === undefined ? 400 : delay);
  };
  /** Chaîne d'un match tout de suite (clic) : mémorisée, sinon calculée */
  football.channelNow = function (m, clubId) {
    var c = football.channel(m);
    if (c && Date.now() - chanAt < 3 * MIN) return c;
    var r = football.resolve(clubId, [m])[m.id];
    chanMap[m.id] = r;
    return r;
  };

  // ---------- planification ----------
  function interval(id, now) {
    var evs = football.matches(id), i, m, ph, day = false;
    for (i = 0; i < evs.length; i++) {
      m = evs[i]; ph = football.phase(m, now);
      if (ph === 'in' || (ph === 'pre' && m.t - now < 10 * MIN)) return MIN;
      if (ph !== 'cx' && ph !== 'pp' && football.dayDiff(m.t, now) === 0) day = true;
    }
    return day ? 15 * MIN : 6 * HOUR;
  }
  function phaseSig(id, now) {
    var t = football.todayMatch(id, now);
    return football.upcoming(id, 3, now).map(function (m) { return m.id + football.phase(m, now); }).join(',') + '|' + (t ? t.id + football.phase(t, now) : '');
  }
  var lastSig = '', timer = null;
  function tick() {
    var teams = football.teams();
    if (!teams.length) { lastSig = ''; return; }
    var now = Date.now(), busy = IPTV.player && IPTV.player.isOpen && IPTV.player.isOpen(), s = '';
    teams.forEach(function (tm) {
      var id = tm.id, c = load(id);
      if (!busy && (!c || (now - c.at >= interval(id, now) && now >= (retryAt[id] || 0)))) football.refresh(id);
      s += id + '#' + phaseSig(id, now) + ';';
    });
    if (s !== lastSig) { var first = lastSig === ''; lastSig = s; if (!first) { bus.emit('football:updated'); football.warm(); } }
  }
  football.tick = tick;
  football.start = function () {
    if (timer) return;
    timer = setInterval(tick, 30000);
    if (timer && timer.unref) timer.unref(); // tests Node : ne garde pas le processus ouvert
    tick();
  };
  /** Équipes favorites du profil courant : club et équipe nationale */
  football.teams = function () {
    var P = IPTV.profiles, out = [], c = P && P.club && P.club(), n = P && P.nation && P.nation();
    if (c) out.push({ id: c, kind: 'club' });
    if (n) out.push({ id: n, kind: 'nation' });
    return out;
  };
  football.enabled = function () { return football.teams().length > 0; };

  bus.on('profile:selected', function () { lastSig = ''; chanMap = {}; tick(); football.warm(1500); });
  bus.on('profiles:changed', function () { lastSig = ''; setTimeout(function () { tick(); bus.emit('football:updated'); football.warm(); }, 100); });
  bus.on('football:updated', function () { football.warm(); });
  bus.on('epg:updated', function () { if (football.enabled()) football.warm(1500); });
  bus.on('catalog:updated', function () { if (football.enabled()) football.warm(1500); });

  // Ligne de l'accueil : « [Équipe] — Prochains matchs » pour le club (kind 'club') ou l'équipe nationale (kind 'nation') ; null si rien à montrer
  football.homeRow = function (kind) {
    var tm = football.teams().filter(function (x) { return x.kind === (kind || 'club'); })[0];
    if (!tm) return null;
    var id = tm.id, club = football.club(id);
    if (!club) return null;
    var horizon = tm.kind === 'nation' ? Date.now() + 30 * 86400000 : Infinity; // équipe nationale : seulement les matchs des 30 prochains jours
    var items = football.upcoming(id, 0).filter(function (m) { return m.t <= horizon; }).slice(0, 3).map(function (m) {
      return { id: 'match:' + m.id + ':' + id, kind: 'match', name: m.home.name + ' – ' + m.away.name, _m: m, _club: id, _sig: football.phase(m) + m.t + (m.hs === null ? '' : m.hs + '-' + m.as) };
    });
    if (!items.length && football.loading(id) && !football.matches(id).length) {
      items = [0, 1, 2].map(function (i) { return { id: 'match:skel' + tm.kind + i, kind: 'match', skeleton: true, name: '', _club: id, _sig: 'sk' }; });
    }
    if (!items.length) return null;
    return { key: tm.kind === 'nation' ? 'nation' : 'club', title: club.name + ' — Prochains matchs', items: items, clubRow: true };
  };
  // Cartes « Match du jour » (une par équipe favorite ; un même match n'apparaît qu'une fois)
  football.dayCards = function () {
    var out = [], seen = {};
    football.teams().forEach(function (tm) {
      var m = football.todayMatch(tm.id);
      if (!m || seen[m.id]) return;
      seen[m.id] = true;
      out.push({ id: 'matchcard:' + m.id, kind: 'matchcard', name: m.home.name + ' – ' + m.away.name, _m: m, _club: tm.id, _sig: football.phase(m) + m.t + (m.hs === null ? '' : m.hs + '-' + m.as) });
    });
    return out;
  };

  football.start();
  IPTV.football = football;
})(window.IPTV);
