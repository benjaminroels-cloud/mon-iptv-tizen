(function (IPTV) {
  'use strict';
  var util = IPTV.util;

  /*
   * Styles de films/séries proposés au profil (« Mes goûts »).
   * id : identifiant stable stocké dans profile.likes (NE JAMAIS renommer un id existant).
   * label : libellé affiché. kw : mots-clés (minuscules, sans accents) reconnus dans
   * les genres d'un contenu (Xtream « genre », groupe M3U) ou le nom de sa catégorie,
   * en français et en anglais.
   */
  var LIST = [
    { id: 'action', label: 'Action', kw: ['action'] },
    { id: 'animation', label: 'Animation', kw: ['animation', 'anime', 'dessin anime', 'cartoon'] },
    { id: 'anime', label: 'Anime / manga', kw: ['anime', 'manga'] },
    { id: 'artsmartiaux', label: 'Arts martiaux', kw: ['arts martiaux', 'martial arts', 'kung fu', 'karate'] },
    { id: 'aventure', label: 'Aventure', kw: ['aventure', 'adventure'] },
    { id: 'biopic', label: 'Biopic', kw: ['biopic', 'biographie', 'biography'] },
    { id: 'bollywood', label: 'Bollywood', kw: ['bollywood', 'hindi'] },
    { id: 'catastrophe', label: 'Catastrophe', kw: ['catastrophe', 'disaster'] },
    { id: 'classiques', label: 'Classiques', kw: ['classique', 'classic', 'classics'] },
    { id: 'comedie', label: 'Comédie', kw: ['comedie', 'comedy', 'humour'] },
    { id: 'comediedramatique', label: 'Comédie dramatique', kw: ['comedie dramatique', 'dramedy'] },
    { id: 'comedieromantique', label: 'Comédie romantique', kw: ['comedie romantique', 'rom-com', 'romcom'] },
    { id: 'cuisine', label: 'Cuisine', kw: ['cuisine', 'cooking'] },
    { id: 'dessinanime', label: 'Dessin animé', kw: ['dessin anime', 'dessins animes', 'cartoon'] },
    { id: 'documentaire', label: 'Documentaire', kw: ['documentaire', 'documentary', 'docu'] },
    { id: 'drame', label: 'Drame', kw: ['drame', 'drama'] },
    { id: 'espionnage', label: 'Espionnage', kw: ['espionnage', 'espion', 'spy', 'spies'] },
    { id: 'famille', label: 'Famille', kw: ['famille', 'family'] },
    { id: 'fantastique', label: 'Fantastique', kw: ['fantastique', 'fantastic'] },
    { id: 'fantasy', label: 'Fantasy / merveilleux', kw: ['fantasy', 'merveilleux', 'heroic fantasy'] },
    { id: 'guerre', label: 'Guerre', kw: ['guerre', 'war', 'guerres'] },
    { id: 'histoire', label: 'Histoire', kw: ['histoire', 'historique', 'history', 'historical'] },
    { id: 'horreur', label: 'Horreur', kw: ['horreur', 'horror', 'epouvante'] },
    { id: 'jeutv', label: 'Jeu TV', kw: ['jeu tv', 'jeux tv', 'jeu televise', 'game show'] },
    { id: 'jeunesse', label: 'Jeunesse', kw: ['jeunesse', 'enfants', 'kids', 'children'] },
    { id: 'kdrama', label: 'K-drama', kw: ['k-drama', 'kdrama', 'coreen'] },
    { id: 'miniserie', label: 'Mini-série', kw: ['mini-serie', 'miniserie', 'limited series'] },
    { id: 'musical', label: 'Musical / musique', kw: ['musical', 'musicals', 'musique', 'music'] },
    { id: 'mystere', label: 'Mystère', kw: ['mystere', 'mystery', 'enigme'] },
    { id: 'nature', label: 'Nature / animaux', kw: ['nature', 'animaux', 'animal', 'wildlife'] },
    { id: 'noel', label: 'Noël', kw: ['noel', 'christmas'] },
    { id: 'policier', label: 'Policier', kw: ['policier', 'crime', 'polar', 'enquete', 'detective'] },
    { id: 'psychologique', label: 'Psychologique', kw: ['psychologique', 'psychological', 'psycho'] },
    { id: 'romance', label: 'Romance', kw: ['romance', 'romantique', 'romantic'] },
    { id: 'scifi', label: 'Science-fiction', kw: ['science fiction', 'science-fiction', 'sci-fi', 'scifi', 'sf'] },
    { id: 'sciences', label: 'Sciences', kw: ['sciences', 'decouverte', 'documentaire scientifique'] },
    { id: 'sitcom', label: 'Sitcom', kw: ['sitcom'] },
    { id: 'soap', label: 'Soap / feuilleton', kw: ['soap', 'soap opera', 'feuilleton', 'telenovela'] },
    { id: 'sport', label: 'Sport', kw: ['sport', 'sports'] },
    { id: 'superheros', label: 'Super-héros', kw: ['super-heros', 'superheros', 'super heros', 'superhero', 'superheroes'] },
    { id: 'suspense', label: 'Suspense', kw: ['suspense', 'suspence'] },
    { id: 'survie', label: 'Survie', kw: ['survie', 'survival'] },
    { id: 'talkshow', label: 'Talk-show', kw: ['talk-show', 'talk show', 'talkshow'] },
    { id: 'telerealite', label: 'Téléréalité', kw: ['telerealite', 'tele-realite', 'reality show', 'reality'] },
    { id: 'teen', label: 'Teen / ados', kw: ['teen', 'teens', 'adolescents', 'ados'] },
    { id: 'thriller', label: 'Thriller', kw: ['thriller'] },
    { id: 'truecrime', label: 'True crime', kw: ['true crime', 'faits divers'] },
    { id: 'voyage', label: 'Voyage', kw: ['voyage', 'travel'] },
    { id: 'western', label: 'Western', kw: ['western', 'westerns'] }
  ];

  // Correspondance par mot entier (évite « sf » dans « transfert »)
  var compiled = null;
  function rx() {
    if (compiled) return compiled;
    compiled = LIST.map(function (g) {
      var parts = g.kw.map(function (k) { return util.norm(k).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); });
      return { id: g.id, re: new RegExp('(^|[^a-z0-9])(' + parts.join('|') + ')($|[^a-z0-9])') };
    });
    return compiled;
  }

  var cache = typeof WeakMap === 'function' ? new WeakMap() : null;
  var catNames = null, catStamp = 0;
  function categoryName(id) {
    if (!id || !IPTV.catalog || !IPTV.catalog.allCategories) return '';
    if (!catNames || Date.now() - catStamp > 60000) {
      catNames = {};
      IPTV.catalog.allCategories().forEach(function (c) { catNames[c.id] = c.name; });
      catStamp = Date.now();
    }
    return catNames[id] || '';
  }

  var genres = {};

  genres.list = function () { return LIST.slice(); };
  genres.get = function (id) { return LIST.filter(function (g) { return g.id === id; })[0] || null; };

  // Ids des styles reconnus pour un contenu (genres + nom de catégorie)
  genres.match = function (item) {
    if (!item) return [];
    if (cache && cache.has(item)) return cache.get(item);
    var text = ' ' + util.norm((item.genres || []).join(' / ') + ' / ' + categoryName(item.categoryId)) + ' ';
    var out = [];
    rx().forEach(function (g) { if (g.re.test(text)) out.push(g.id); });
    if (cache) cache.set(item, out);
    return out;
  };

  genres._reset = function () { compiled = null; catNames = null; cache = typeof WeakMap === 'function' ? new WeakMap() : null; };
  IPTV.genres = genres;
})(window.IPTV);
