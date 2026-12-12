(function (IPTV) {
  'use strict';
  /*
   * Configuration du club favori (aucune clé API : ESPN, accès public).
   * - table : « compétition → diffuseur », utilisée seulement si le guide TV (EPG) de la playlist ne donne pas le match.
   *   slugs  = identifiants de compétition ESPN ; label = nom affiché ; names = noms de chaînes à chercher dans la playlist
   *   (comparaison tolérante : majuscules, « HD », « FHD », « FR », « 4K »… ignorés ; « bein sports 1 » = « beIN SPORTS 1 FHD »).
   *   Une chaîne n'est retenue par cette table que si elle est la SEULE candidate : jamais de chaîne au hasard.
   * - Pour la changer sans toucher au code : settings.footballBroadcasters (même format) dans le stockage de l'appli.
   * Diffuseurs vérifiés le 12/12/2026 (saison 2026-2027) : Ligue 1 = Ligue 1+ (beIN Sports dès l'été 2027) ; Ligue des champions,
   * Europa, Conférence, Premier League = Canal+ en France, Proximus/Telenet (Play Sports) + RTL en Belgique ; Coupe de France = beIN Sports ;
   * Bundesliga = beIN Sports ; LaLiga, Serie A = DAZN ; Jupiler Pro League = DAZN (Pickx Sports / Play Sports).
   */
  var CANAL = ['canal+', 'canal+ foot', 'canal+ sport', 'canal+ sport 360', 'canal+ live'];
  var BE = ['pickx sports', 'play sports', 'rtl club'];
  IPTV.footballConfig = {
    table: [
      { slugs: ['fra.1'], label: 'Ligue 1+', names: ['ligue 1+', 'ligue1+', 'l1+', 'ligue 1 plus'] },
      { slugs: ['uefa.champions', 'uefa.europa', 'uefa.europa.conf', 'uefa.super_cup'], label: 'Canal+', names: CANAL.concat(BE) },
      { slugs: ['eng.1'], label: 'Canal+', names: CANAL },
      { slugs: ['fra.coupe_de_france', 'fra.super_cup'], label: 'beIN Sports', names: ['bein sports', 'bein sports max'] },
      { slugs: ['ger.1'], label: 'beIN Sports', names: ['bein sports', 'bein sports max'] },
      { slugs: ['esp.1', 'ita.1'], label: 'DAZN', names: ['dazn'] },
      { slugs: ['bel.1', 'bel.2'], label: 'DAZN', names: ['dazn', 'pickx sports', 'play sports'] },
      // Équipes nationales : TF1 pour les Bleus (sources contradictoires : M6 pour les grandes compétitions, beIN Sports pour la Coupe du monde 2026)
      { slugs: ['uefa.nations', 'fifa.friendly', 'fifa.worldq.uefa', 'uefa.euroq', 'uefa.euro', 'fifa.world'], label: 'TF1 / M6', names: ['tf1', 'm6'] }
    ],
    // Noms français des compétitions (slug ESPN) ; sinon le nom donné par ESPN
    competitions: {
      'fra.1': 'Ligue 1', 'fra.2': 'Ligue 2', 'fra.coupe_de_france': 'Coupe de France', 'fra.super_cup': 'Trophée des champions',
      'uefa.champions': 'Ligue des champions', 'uefa.europa': 'Ligue Europa', 'uefa.europa.conf': 'Ligue Conférence',
      'uefa.super_cup': 'Supercoupe d\'Europe', 'fifa.intercontinental_cup': 'Coupe intercontinentale',
      'eng.1': 'Premier League', 'esp.1': 'LaLiga', 'ita.1': 'Serie A', 'ger.1': 'Bundesliga',
      'bel.1': 'Jupiler Pro League', 'bel.2': 'Challenger Pro League', 'bel.cup': 'Coupe de Belgique',
      'uefa.nations': 'Ligue des nations', 'fifa.world': 'Coupe du monde', 'fifa.worldq.uefa': 'Qualifs Coupe du monde', 'uefa.euro': 'Euro', 'uefa.euroq': 'Qualifs Euro', 'fifa.friendly': 'Match amical',
      'ned.1': 'Eredivisie', 'por.1': 'Liga Portugal', 'club.friendly': 'Match amical'
    },
    // Noms français des équipes nationales (id ESPN)
    nationsFr: { '478': 'France', '459': 'Belgique', '164': 'Espagne', '482': 'Portugal', '481': 'Allemagne', '162': 'Italie', '448': 'Angleterre', '449': 'Pays-Bas', '205': 'Brésil', '202': 'Argentine', '477': 'Croatie', '2869': 'Maroc', '475': 'Suisse' },
    // Autres écritures d'un club dans un guide TV (id ESPN → noms normalisés, sans accent)
    aliases: { '160': ['psg', 'paris sg', 'paris saint germain', 'paris st germain'] }
  };
})(window.IPTV);
