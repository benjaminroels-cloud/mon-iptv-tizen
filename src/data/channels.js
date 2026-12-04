(function (IPTV) {
  'use strict';
  var util = IPTV.util;

  /*
   * Regroupement des chaînes en direct présentes en plusieurs qualités (« TF1 HD », « TF1 FHD », « TF1 4K HEVC »…),
   * éventuellement dans des catégories différentes, en une seule chaîne.
   * - parse(name) : qualité reconnue + nom de base + clé de regroupement (préfixe pays inclus : « FR| » ≠ « BE| »).
   * - group(live) : liste affichée ; une chaîne en une seule version reste l'objet d'origine (ids inchangés),
   *   un groupe = {id:'g:'+source+':'+clé, variants:[chaînes d'origine], categoryIds:[…], …}.
   * - pick(group) : version à lire selon la qualité choisie pour cette chaîne, sinon la qualité par défaut.
   * Réglages (settings) : groupQualities (true par défaut), liveQuality ('best'|'4K'|'FHD'|'HD'|'SD'),
   * chanQuality {groupId: libellé de version} (choix fait dans le lecteur).
   */
  var RANK = { '4K': 4, FHD: 3, HD: 2, SD: 1 };
  // Petites capitales / exposants fréquents dans les playlists (ᴴᴰ est déjà ramené à HD par NFKC)
  var SMALL = { 'ʜ': 'H', 'ᴅ': 'D', 'ғ': 'F', 'ꜰ': 'F', 'ꜱ': 'S', 'ᴋ': 'K', 'ᴜ': 'U', 'ᴠ': 'V', 'ᴇ': 'E', 'ᴄ': 'C', 'ʀ': 'R', 'ᴀ': 'A', 'ᴡ': 'W' };

  var TAGS = [
    { re: /^(4K|UHD|2160P?|8K)$/, q: '4K' },
    { re: /^(FHD|1080P?|1080I)$/, q: 'FHD' },
    { re: /^(HD|720P?|HQ)$/, q: 'HD' },
    { re: /^(SD|480P?|576P?|LQ|LOW)$/, q: 'SD' },
    { re: /^(HEVC|H265|H\.265|X265)$/, c: 'HEVC' },
    { re: /^(H264|H\.264|X264|AVC)$/, c: '' },
    { re: /^(50|60|25|30)FPS$|^FPS(50|60)$/, f: true },
    { re: /^(HDR|HDR10|DOLBY|RAW|BACKUP|BK|ALT|MULTI|ᴿᴬᵂ)$/, x: true }
  ];

  // Codes seuls (pas « France », qui fait partie de noms comme « France 2 »)
  var COUNTRY = /^(FR|FRA|BE|BEL|CH|LU|LUX|CA|QC|MA|DZ|TN|AFR|VIP|TNT)$/;

  function clean(s) {
    s = String(s || '');
    try { s = s.normalize('NFKC'); } catch (e) { /* ancien moteur */ }
    return s.replace(/[ʜᴅғꜰꜱᴋᴜᴠᴇᴄʀᴀᴡ]/g, function (c) { return SMALL[c] || c; })
      .replace(/[◉●○◎★☆✓✔✅►▶•♦◆■□▪⚡🔴🟢]/g, ' '); // décorations
  }

  function parse(name) {
    var s = clean(name).trim(), prefix = '', pm, guard = 0;
    // Préfixes successifs « |FR| », « FR: », « [4K] », « FR - » (codes pays ou qualité) : retirés du nom
    while (guard++ < 4 && (pm = s.match(/^\s*[|[(]?\s*([A-Za-z0-9]{2,8})\s*[|\]):]\s*/) || s.match(/^\s*([A-Z]{2,3})\s+-\s+/))) {
      var tok = pm[1].toUpperCase(), isTag = TAGS.some(function (g) { return g.re.test(tok); });
      if (!prefix && !isTag) prefix = tok;
      s = s.slice(pm[0].length) + (isTag ? ' ' + tok : ''); // une qualité en préfixe (« |4K| ») est analysée comme les autres
    }
    s = s.replace(/\b([HX])\.26([45])\b/gi, '$126$2'); // « H.265 » : un seul jeton
    var qual = '', codec = '', fps = '', extra = [];
    // Jetons séparés par espaces / ponctuation ; les crochets « [FHD] » « (4K) » sont des jetons comme les autres
    var kept = s.split(/[\s|[\]()_\-–:.]+/).filter(function (tok) {
      if (!tok) return false;
      var T = tok.toUpperCase();
      for (var i = 0; i < TAGS.length; i++) {
        var g = TAGS[i];
        if (!g.re.test(T)) continue;
        if (g.q) { if (!qual || RANK[g.q] > RANK[qual]) qual = g.q; } else if (g.c !== undefined) { if (g.c) codec = g.c; } else if (g.f) fps = T.replace(/\D/g, '') + 'FPS'; else extra.push(T);
        return false;
      }
      return true;
    });
    // Codes pays au début ou à la fin (« FR TF1 », « TF1 [FR] ») : pas dans la clé, une même chaîne FR/BE est regroupée
    while (kept.length > 1 && COUNTRY.test(kept[0].toUpperCase())) { if (!prefix) prefix = kept[0].toUpperCase(); kept.shift(); }
    while (kept.length > 1 && COUNTRY.test(kept[kept.length - 1].toUpperCase())) kept.pop();
    var base = kept.join(' ').trim() || s.trim();
    var key = util.norm(base).replace(/[^a-z0-9+]/g, '');
    var label = [qual, codec, fps].concat(extra).filter(Boolean).join(' ');
    return { prefix: prefix, base: base, quality: qual, rank: qual ? RANK[qual] : 2, codec: codec, label: label, key: key,
      display: base };
  }

  // Analyse mémorisée hors de l'objet (le catalogue est sauvegardé tel quel dans IndexedDB)
  var parsed = new WeakMap();
  function q(ch) {
    var p = parsed.get(ch);
    if (!p) { p = parse(ch.name); parsed.set(ch, p); }
    return p;
  }

  function settings() { return IPTV.store.get('settings', {}) || {}; }

  var channels = { _parse: parse, RANK: RANK };

  channels.enabled = function () { return settings().groupQualities !== false; };

  /** Liste affichée à partir des chaînes d'origine (ordre et numéros conservés : position de la 1re version) */
  channels.group = function (live, force) {
    if (!force && !channels.enabled()) return live;
    var groups = {}, order = [];
    live.forEach(function (ch) {
      var p = q(ch);
      var k = ch.sourceId + ':' + p.key;
      if (!p.key) k = ch.id; // nom vide après nettoyage : pas de regroupement
      var g = groups[k];
      if (!g) { g = groups[k] = { k: k, list: [] }; order.push(g); }
      g.list.push(ch);
    });
    return order.map(function (g) {
      if (g.list.length === 1) return g.list[0];
      var vs = g.list.slice().sort(function (a, b) { return q(b).rank - q(a).rank || (q(a).codec ? 1 : 0) - (q(b).codec ? 1 : 0); });
      // Libellés uniques (« FHD », « FHD (2) »…) ; sans qualité indiquée : « Standard »
      var seen = {};
      vs.forEach(function (v) {
        var l = q(v).label || 'Standard';
        seen[l] = (seen[l] || 0) + 1;
        v._label = seen[l] > 1 ? l + ' (' + seen[l] + ')' : l;
      });
      var first = g.list[0], cats = [], epgIds = [];
      g.list.forEach(function (v) {
        if (cats.indexOf(v.categoryId) < 0) cats.push(v.categoryId);
        if (v.epgId && epgIds.indexOf(v.epgId) < 0) epgIds.push(v.epgId);
      });
      return {
        id: 'g:' + g.k, kind: 'live', grouped: true, sourceId: first.sourceId, name: q(first).display,
        logo: (vs.filter(function (v) { return v.logo; })[0] || first).logo || '',
        categoryId: first.categoryId, categoryIds: cats, num: first.num,
        epgId: epgIds[0], epgIds: epgIds, variants: vs, url: vs[0].url
      };
    });
  };

  /** Version à lire : choix mémorisé pour ce groupe, sinon qualité par défaut (la plus proche en dessous, puis au-dessus) */
  channels.pick = function (item) {
    if (!item || !item.variants) return item;
    var s = settings(), vs = item.variants;
    var chosen = s.chanQuality && s.chanQuality[item.id];
    if (chosen) for (var i = 0; i < vs.length; i++) if (vs[i]._label === chosen) return vs[i];
    var want = s.liveQuality && RANK[s.liveQuality];
    if (!want) return vs[0]; // « la meilleure »
    var below = vs.filter(function (v) { return q(v).rank <= want; });
    return below.length ? below[0] : vs[vs.length - 1];
  };

  /** Mémorise la version choisie pour une chaîne (null : revenir à la qualité par défaut) */
  channels.choose = function (item, label) {
    var s = settings();
    s.chanQuality = s.chanQuality || {};
    if (label) s.chanQuality[item.id] = label; else delete s.chanQuality[item.id];
    IPTV.store.set('settings', s);
  };

  IPTV.channels = channels;
})(window.IPTV);
