(function (IPTV) {
  'use strict';

  var AVATARS = [
    { id: 'fox', svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="18" fill="#FF7A1A"/><polygon points="20,24 40,40 18,52" fill="#C2410C"/><polygon points="80,24 60,40 82,52" fill="#C2410C"/><ellipse cx="50" cy="58" rx="30" ry="26" fill="#FDBA74"/><ellipse cx="50" cy="68" rx="14" ry="10" fill="#FFF7ED"/><circle cx="39" cy="54" r="4" fill="#1F2937"/><circle cx="61" cy="54" r="4" fill="#1F2937"/><ellipse cx="50" cy="66" rx="4" ry="3" fill="#1F2937"/></svg>' },
    { id: 'cat', svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="18" fill="#8B5CF6"/><polygon points="22,46 28,18 46,34" fill="#F5F3FF"/><polygon points="78,46 72,18 54,34" fill="#F5F3FF"/><circle cx="50" cy="58" r="30" fill="#F5F3FF"/><ellipse cx="40" cy="54" rx="4" ry="5" fill="#1F2937"/><ellipse cx="60" cy="54" rx="4" ry="5" fill="#1F2937"/><polygon points="46,62 54,62 50,66" fill="#F472B6"/><path d="M20 62 L38 65 M20 70 L38 68 M80 62 L62 65 M80 70 L62 68" stroke="#1F2937" stroke-width="2" stroke-linecap="round" fill="none"/><path d="M50 66 Q46 72 42 70 M50 66 Q54 72 58 70" stroke="#1F2937" stroke-width="2" stroke-linecap="round" fill="none"/></svg>' },
    { id: 'panda', svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="18" fill="#0EA5E9"/><circle cx="28" cy="30" r="11" fill="#1F2937"/><circle cx="72" cy="30" r="11" fill="#1F2937"/><circle cx="50" cy="54" r="32" fill="#FFFFFF"/><ellipse cx="38" cy="50" rx="9" ry="11" fill="#1F2937"/><ellipse cx="62" cy="50" rx="9" ry="11" fill="#1F2937"/><circle cx="38" cy="50" r="3" fill="#FFFFFF"/><circle cx="62" cy="50" r="3" fill="#FFFFFF"/><ellipse cx="50" cy="66" rx="5" ry="3.5" fill="#1F2937"/><path d="M44 74 Q50 79 56 74" stroke="#1F2937" stroke-width="2.5" stroke-linecap="round" fill="none"/></svg>' },
    { id: 'robot', svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="18" fill="#14B8A6"/><line x1="50" y1="30" x2="50" y2="20" stroke="#E2E8F0" stroke-width="4"/><circle cx="50" cy="17" r="5" fill="#FACC15"/><rect x="24" y="30" width="52" height="46" rx="10" fill="#E2E8F0"/><rect x="34" y="44" width="12" height="10" rx="3" fill="#0F172A"/><rect x="54" y="44" width="12" height="10" rx="3" fill="#0F172A"/><rect x="38" y="62" width="24" height="5" rx="2" fill="#0F172A"/></svg>' },
    { id: 'astronaut', svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="18" fill="#6366F1"/><circle cx="50" cy="50" r="31" fill="#FFFFFF"/><ellipse cx="50" cy="54" rx="22" ry="18" fill="#1E293B"/><circle cx="42" cy="47" r="4" fill="#60A5FA"/><path d="M42 61 Q50 67 58 61" stroke="#93C5FD" stroke-width="2.5" stroke-linecap="round" fill="none"/></svg>' },
    { id: 'owl', svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="18" fill="#F59E0B"/><polygon points="26,34 30,18 42,30" fill="#78350F"/><polygon points="74,34 70,18 58,30" fill="#78350F"/><ellipse cx="50" cy="56" rx="28" ry="30" fill="#92400E"/><ellipse cx="50" cy="80" rx="14" ry="8" fill="#FDE68A"/><circle cx="38" cy="50" r="11" fill="#FEF3C7"/><circle cx="62" cy="50" r="11" fill="#FEF3C7"/><circle cx="38" cy="50" r="5" fill="#1F2937"/><circle cx="62" cy="50" r="5" fill="#1F2937"/><polygon points="46,58 54,58 50,66" fill="#F97316"/></svg>' },
    { id: 'lion', svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="18" fill="#EF4444"/><circle cx="50" cy="52" r="36" fill="#FACC15"/><circle cx="50" cy="54" r="24" fill="#FDE68A"/><circle cx="42" cy="50" r="3.5" fill="#1F2937"/><circle cx="58" cy="50" r="3.5" fill="#1F2937"/><polygon points="46,60 54,60 50,65" fill="#92400E"/><path d="M50 65 Q45 72 41 69 M50 65 Q55 72 59 69" stroke="#92400E" stroke-width="2" stroke-linecap="round" fill="none"/></svg>' },
    { id: 'rabbit', svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="18" fill="#FB7185"/><ellipse cx="38" cy="24" rx="8" ry="22" fill="#FFFFFF"/><ellipse cx="62" cy="24" rx="8" ry="22" fill="#FFFFFF"/><ellipse cx="38" cy="26" rx="3.5" ry="13" fill="#FECDD3"/><ellipse cx="62" cy="26" rx="3.5" ry="13" fill="#FECDD3"/><circle cx="50" cy="62" r="26" fill="#FFFFFF"/><circle cx="41" cy="60" r="3.5" fill="#1F2937"/><circle cx="59" cy="60" r="3.5" fill="#1F2937"/><circle cx="34" cy="70" r="4" fill="#FECDD3"/><circle cx="66" cy="70" r="4" fill="#FECDD3"/><ellipse cx="50" cy="68" rx="3.5" ry="2.5" fill="#E11D48"/><path d="M45 73 Q50 77 55 73" stroke="#1F2937" stroke-width="2" stroke-linecap="round" fill="none"/></svg>' },
    { id: 'dino', svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="18" fill="#10B981"/><polygon points="34,38 42,22 50,38" fill="#065F46"/><polygon points="50,38 58,22 66,38" fill="#065F46"/><ellipse cx="50" cy="56" rx="30" ry="24" fill="#ECFDF5"/><circle cx="40" cy="52" r="4.5" fill="#064E3B"/><circle cx="60" cy="52" r="4.5" fill="#064E3B"/><circle cx="41.5" cy="50.5" r="1.5" fill="#FFFFFF"/><circle cx="61.5" cy="50.5" r="1.5" fill="#FFFFFF"/><path d="M40 66 Q50 72 60 66" stroke="#064E3B" stroke-width="3" stroke-linecap="round" fill="none"/></svg>' },
    { id: 'unicorn', svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="18" fill="#D946EF"/><ellipse cx="50" cy="44" rx="30" ry="24" fill="#F0ABFC"/><polygon points="50,10 44,38 56,38" fill="#FACC15"/><ellipse cx="50" cy="62" rx="24" ry="22" fill="#FFFFFF"/><circle cx="40" cy="60" r="4" fill="#1F2937"/><circle cx="60" cy="60" r="4" fill="#1F2937"/><circle cx="34" cy="70" r="3.5" fill="#FBCFE8"/><circle cx="66" cy="70" r="3.5" fill="#FBCFE8"/><path d="M44 70 Q50 75 56 70" stroke="#1F2937" stroke-width="2.5" stroke-linecap="round" fill="none"/></svg>' },
    { id: 'alien', svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="18" fill="#A3E635"/><line x1="40" y1="22" x2="34" y2="10" stroke="#1F2937" stroke-width="2.5"/><line x1="60" y1="22" x2="66" y2="10" stroke="#1F2937" stroke-width="2.5"/><circle cx="34" cy="8" r="4" fill="#FACC15"/><circle cx="66" cy="8" r="4" fill="#FACC15"/><ellipse cx="50" cy="52" rx="30" ry="34" fill="#C084FC"/><ellipse cx="38" cy="50" rx="9" ry="11" fill="#FFFFFF"/><ellipse cx="62" cy="50" rx="9" ry="11" fill="#FFFFFF"/><circle cx="40" cy="52" r="4" fill="#1F2937"/><circle cx="64" cy="52" r="4" fill="#1F2937"/><path d="M42 72 Q50 78 58 72" stroke="#1F2937" stroke-width="2.5" stroke-linecap="round" fill="none"/></svg>' },
    { id: 'penguin', svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="18" fill="#1E3A8A"/><ellipse cx="50" cy="56" rx="28" ry="34" fill="#0F172A"/><ellipse cx="50" cy="62" rx="18" ry="24" fill="#FFFFFF"/><circle cx="42" cy="40" r="5" fill="#FFFFFF"/><circle cx="58" cy="40" r="5" fill="#FFFFFF"/><circle cx="42" cy="40" r="2.5" fill="#0F172A"/><circle cx="58" cy="40" r="2.5" fill="#0F172A"/><polygon points="44,50 56,50 50,60" fill="#FB923C"/><ellipse cx="40" cy="88" rx="7" ry="4" fill="#FB923C"/><ellipse cx="60" cy="88" rx="7" ry="4" fill="#FB923C"/></svg>' },
    { id: 'bear', svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="18" fill="#B45309"/><circle cx="28" cy="28" r="11" fill="#78350F"/><circle cx="72" cy="28" r="11" fill="#78350F"/><circle cx="50" cy="54" r="32" fill="#F5CBA7"/><ellipse cx="50" cy="66" rx="14" ry="11" fill="#FDEBD0"/><circle cx="40" cy="50" r="4" fill="#1F2937"/><circle cx="60" cy="50" r="4" fill="#1F2937"/><ellipse cx="50" cy="60" rx="5" ry="4" fill="#1F2937"/><path d="M50 64 L50 68 M44 70 Q50 74 56 70" stroke="#1F2937" stroke-width="2.5" stroke-linecap="round" fill="none"/></svg>' },
    { id: 'frog', svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="18" fill="#15803D"/><circle cx="32" cy="36" r="12" fill="#FFFFFF"/><circle cx="68" cy="36" r="12" fill="#FFFFFF"/><circle cx="34" cy="38" r="5" fill="#1F2937"/><circle cx="66" cy="38" r="5" fill="#1F2937"/><ellipse cx="50" cy="62" rx="36" ry="24" fill="#A3E635"/><path d="M30 64 Q50 80 70 64" stroke="#14532D" stroke-width="3" stroke-linecap="round" fill="none"/></svg>' },
    { id: 'ghost', svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="18" fill="#06B6D4"/><path d="M24 50 Q24 22 50 22 Q76 22 76 50 L76 82 L68 74 L60 82 L50 74 L40 82 L32 74 L24 82 Z" fill="#FFFFFF"/><ellipse cx="40" cy="48" rx="4" ry="6" fill="#1F2937"/><ellipse cx="60" cy="48" rx="4" ry="6" fill="#1F2937"/><ellipse cx="50" cy="62" rx="5" ry="6" fill="#1F2937"/><circle cx="32" cy="60" r="4" fill="#FBCFE8"/><circle cx="68" cy="60" r="4" fill="#FBCFE8"/></svg>' },
    { id: 'star', svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="18" fill="#FACC15"/><polygon points="50,16 58.8,37.9 82.3,39.5 64.3,54.6 70,77.5 50,65 30,77.5 35.7,54.6 17.7,39.5 41.2,37.9" fill="#FFFFFF"/><circle cx="44" cy="46" r="2.5" fill="#1F2937"/><circle cx="56" cy="46" r="2.5" fill="#1F2937"/><path d="M44 54 Q50 59 56 54" stroke="#1F2937" stroke-width="2.5" stroke-linecap="round" fill="none"/></svg>' }
  ];

  // Avatars illustrés (images publiées dans docs/avatars/<id>.jpg), affichés en premier.
  // Ids stables : ils sont stockés dans les profils.
  var PHOTOS = ['p-noel-lutin', 'p-noel-santa', 'p-noel-renne', 'p-noel-bonhomme',
    'p-horreur-citrouille', 'p-horreur-fantome', 'p-horreur-squelette', 'p-horreur-zombie', 'p-horreur-vampire',
    'p-chat-noir', 'p-sorcier', 'p-sorciere', 'p-superheros', 'p-astronaute', 'p-dragon', 'p-princesse',
    'p-chevalier', 'p-gamer', 'p-foot', 'p-licorne'];

  function base() {
    var b = IPTV.app && IPTV.app.remoteBase ? IPTV.app.remoteBase() : '';
    return b || '../docs/'; // banc dev : servi depuis /dev/
  }

  var all = null, allBase = null;
  function list() {
    var b = base();
    if (all && allBase === b) return all;
    allBase = b;
    // Avatars personnels empaquetés dans la coquille (chemins relatifs à l'index.html local de la TV)
    var local = (window.LOCAL_AVATARS || []).map(function (a) {
      return { id: a.id, svg: '<img class="avatar-img" src="' + a.src + '" alt="">' };
    });
    all = local.concat(PHOTOS.map(function (id) {
      return { id: id, svg: '<img class="avatar-img" src="' + b + 'avatars/' + id + '.jpg" alt="">' };
    })).concat(AVATARS);
    return all;
  }

  function get(id) {
    var l = list();
    for (var i = 0; i < l.length; i++) {
      if (l[i].id === id) {
        return l[i].svg;
      }
    }
    return AVATARS[0].svg;
  }

  IPTV.avatars = {
    list: list,
    get: get
  };
})(window.IPTV);
