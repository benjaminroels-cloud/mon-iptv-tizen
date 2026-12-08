# CLAUDE.md — Mon IPTV (Tizen, Samsung QE75Q60C)

## Architecture (détails : ARCHITECTURE.md)
- `shell/` = coquille installée UNE fois sur la TV (config.xml, index.html, loader.js, icon.png). Elle télécharge `docs/version.json`, `docs/app.js`, `docs/app.css` depuis GitHub Pages, les met en cache dans localStorage et les exécute (hors ligne : cache).
- `src/` = vrai code, concaténé par `node build.js` → `docs/app.js` + `docs/app.css` (ordre : `src/manifest.json`).
- `docs/` = publié par GitHub Pages (branche main, dossier /docs). `docs/test/` = playlists et EPG de démo légales.
- `dev/` = banc navigateur : `node dev/server.js` puis http://localhost:8787/dev/ (lecture via `<video>` au lieu d'AVPlay).
- `tests/` = `node --test tests/core.test.js` (cœur : parsers, store, profils, suivi, nouveautés, enfant, reco).

## Règles
1. **Aucun identifiant IPTV dans le repo** (ni URL Xtream réelle, ni utilisateur/mot de passe, ni playlist privée). Ils sont saisis sur la TV et restent dans son localStorage.
2. **Ne jamais casser le stockage des profils sans migration** : clés hors `iptv.cache.*` = données utilisateur. Changement de format → `SCHEMA_VERSION + 1` et `MIGRATIONS[n]` dans `src/core/store.js` + test dans `tests/core.test.js`.
3. **Chaque mise à jour** : `node --test tests/core.test.js` → `node build.js` (refuse `?.`, `??` et les erreurs de syntaxe) → test dans `dev/` → **incrémenter `docs/version.json`** (sinon la TV ne télécharge pas) → `node build.js` → `git push`.
4. JavaScript ES2017 max, IIFE `(function (IPTV) { ... })(window.IPTV);`, pas de bibliothèque externe.
4b. **Publication directe** (demande de l'utilisateur, 06/12/2026) : plus de passage par la version de test, chaque évolution part en nouvelle version. `node build.js` sauvegarde d'abord la version en ligne dans `docs/versions/<version>/` (15 dernières gardées). Retour arrière : `node rollback.js` (liste) puis `node rollback.js 1.2.22` → remet ce contenu en ligne sous un nouveau numéro → `git push`. `node build.js --beta` (docs/beta/) reste possible si l'utilisateur le demande.
4c. **Deux canaux** (demande de l'utilisateur, 07/12/2026) : les améliorations demandées visent les TV de la maison (Samsung + Chromecast, code dans `docs/`). La version publique (APK vendu) vit sur https://moniptv.github.io/ (dépôt moniptv/moniptv.github.io cloné dans `..\moniptv.github.io` ; page de vente, légal et tv.apk dans `site/`) et n'est mise à jour **qu'après validation** par l'utilisateur : `node publish-public.js` (ou `node publish-public.js 1.2.40` pour une sauvegarde) copie, commit et pousse ce site. Licence : https://moniptv-licence.mesapps.workers.dev. **Aucune adresse publique ne doit contenir le nom de l'utilisateur** (demande du 08/12/2026). Ne jamais lancer publish-public.js sans cette validation.
5. Modifier `shell/` (config.xml, privilèges, icône, loader.js) impose une **réinstallation** sur la TV (`shell\package.ps1 -Install`). Tout le reste se met à jour par `git push`.
5c. **Télécommande Chromecast sans touches de couleur ni INFO** : toute action liée à une touche de couleur doit aussi être accessible par OK, appui long OK (lecteur : menu Options) ou un bouton à l'écran.
5b. **Google TV (Chromecast)** : `android/` = coquille Android (WebView + ExoPlayer ; `assets/android-shim.js` imite `webapis.avplay` et `tizen.application`, le code de `src/` est le même). `powershell -File android\build.ps1 [-Install -Tv IP]` (outils dans `~\android-tools`). Garder `android/moniptv.keystore` + `keystore.pass` (ignorés par git) : une autre clé impose de désinstaller l'appli.
6. Outils Tizen : lancer avec `$env:__COMPAT_LAYER='RunAsInvoker'` et le JDK `~\tizen-studio\jdk\bin` dans le PATH (ils demandent l'élévation sans en avoir besoin).

## Répartition des modèles (à réutiliser pour les évolutions)
| Modèle | Tâches |
|---|---|
| **Opus** (session principale, jamais délégué) | architecture de la coquille et chargement distant avec cache ; lecteur AVPlay ; schéma de stockage et migrations ; moteur de recommandation ; détection nouvelles saisons/épisodes ; parsing Xtream, M3U, EPG ; installation Tizen (sdb, certificat, packaging) et débogage TV ; revue finale du code |
| **Sonnet** (`model: "sonnet"`) | écrans (profils, accueil, fiches, guide, recherche, Paramètres, Enfant) ; navigation télécommande et focus ; badges et rubans ; pop-ups ; tests ; README.md |
| **Haiku** (`model: "haiku"`) | avatars SVG ; mots-clés Enfant ; textes FR ; playlists et données de test ; incrémentation de version.json ; tâches simples sur fichiers |

Règles de délégation : brief autonome (fichiers, API à respecter, critère de fin) ; l'architecte relit et intègre ; après deux échecs d'un sous-agent sur la même tâche, Opus la reprend.
