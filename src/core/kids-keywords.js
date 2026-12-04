(function (IPTV) {
  'use strict';

  // Mots-clés en minuscules, sans accents (comparaison après normalisation).
  IPTV.kidsKeywords = {
    include: [
      'enfant', 'enfants', 'kids', 'kid', 'kidz', 'jeunesse', 'animation',
      'dessin anime', 'dessins animes', 'dessins', 'junior', 'famille', 'family',
      'cartoon', 'cartoons', 'cartoon network', 'cartoonito', 'disney', 'disney junior',
      'pixar', 'dreamworks', 'nickelodeon', 'nick jr', 'gulli', 'tiji', 'canal j',
      'boomerang', 'piwi', 'baby', 'bebe', 'babytv', 'children', 'childrens', 'toons',
      'toonami', 'manga kids', 'minikids', 'mini kids', 'ludo', 'okoo', 'teletoon',
      'tfou', 'tfou max', 'boing', 'ketnet', 'cbeebies', 'cbbc', 'pbs kids',
      'discovery kids', 'kabillion', 'jimjam', 'kinder', 'enfance', 'bambini',
      'infantil', 'ninos', 'petits', 'anime', 'mangas'
    ],
    exclude: [
      'adult', 'adulte', 'xxx', '18+', '+18', 'porn', 'horreur', 'horror',
      'erotic', 'erotique', 'hot', 'sexy'
    ]
  };
})(window.IPTV);
