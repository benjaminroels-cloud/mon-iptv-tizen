# Mon IPTV — application Samsung (Tizen 7)

Application IPTV pour la TV Samsung **QE75Q60C** (Tizen 7).

- Dépôt public : `https://github.com/benjaminroels-cloud/mon-iptv-tizen`
- Page GitHub Pages (code servi à la TV) : `https://benjaminroels-cloud.github.io/mon-iptv-tizen/`

> **Important : aucun identifiant IPTV ne doit être mis dans le dépôt.**
> Ni URL Xtream réelle, ni nom d'utilisateur, ni mot de passe, ni playlist privée.
> Ils se saisissent sur la TV (Paramètres → Sources) et restent dans la mémoire de la TV.
> Le dépôt est public : tout ce qui y entre est visible par tout le monde.

---

## 1. Présentation et fonctions

L'application se compose de deux parties :

- une **coquille** installée une seule fois sur la TV ;
- le **code de l'application**, hébergé sur GitHub Pages. La TV le télécharge et le garde en cache.

Conséquence : pour mettre à jour l'application, un simple `git push` suffit.

Fonctions :

- TV en direct, films et séries, à partir de sources M3U ou Xtream.
- Plusieurs profils (adulte ou enfant), avec avatar et code PIN.
- Mode Enfant : seules les catégories autorisées sont visibles.
- Favoris, suivi « vu / en cours / non vu », reprise de lecture.
- Détection des nouvelles saisons et des nouveaux épisodes des séries suivies.
- Recommandations et accueil personnalisé.
- Guide des programmes (EPG) et recherche.
- Lecteur : pistes audio, sous-titres, format d'image, zapping, chaîne précédente.
- Sauvegarde et restauration des profils (fichier, clé USB ou code).
- Fonctionne hors ligne avec le dernier code en cache.

---

## 2. Utilisation à la télécommande

### Touches générales

| Touche | Action |
|---|---|
| Flèches | Se déplacer |
| OK | Valider / ouvrir |
| OK long (plus de 0,6 s) | Menu contextuel sur une vignette ou un épisode |
| Retour | Revenir en arrière (depuis l'accueil, quitter) |
| ROUGE | Ajouter / retirer des favoris |
| VERT | Marquer vu / non vu (films, séries, épisodes) |
| JAUNE | Gérer les catégories (masquer, déplacer) ; dans le Guide : filtrer par catégorie |
| BLEU | Descendre une catégorie (Paramètres → Catégories) |

Les rappels de couleurs sont affichés en bas de chaque écran. Ils changent selon l'écran :

- Accueil et fiche : ROUGE = favori, VERT = vu / non vu.
- Listes (Direct, Films, Séries) : ROUGE = favori, VERT = vu / non vu (pas pour le direct), JAUNE = catégories.
- Guide : JAUNE = filtre, ROUGE = favori.
- Paramètres → Catégories : VERT = masquer / afficher, JAUNE = monter, BLEU = descendre.

La **recherche** s'ouvre depuis le menu de l'application (la touche BLEU n'est pas utilisée pour cela dans la version actuelle).

### Dans le lecteur

| Touche | Chaîne en direct | Film / épisode |
|---|---|---|
| ROUGE | Pistes audio | Pistes audio |
| VERT | Sous-titres | Sous-titres |
| JAUNE | Format d'image | Format d'image |
| INFO | Affiche / masque le bandeau | Affiche / masque le bandeau |
| HAUT / BAS | Chaîne suivante / précédente | +5 min / −5 min |
| GAUCHE / DROITE | Affiche le bandeau | −10 s / +10 s |
| CH+ / CH− | Zapping | Épisode suivant / précédent |
| BLEU ou PRE-CH | Chaîne précédente | — |
| Chiffres | Numéro de chaîne (validation automatique) | — |
| OK | Affiche le bandeau | Lecture / pause |
| Avance / retour rapide | — | +60 s / −60 s |
| Lecture / Pause | — | Lecture / pause |
| Stop | Ferme le lecteur | Ferme le lecteur |
| Retour | Masque le bandeau, puis ferme le lecteur | Masque le bandeau, puis ferme le lecteur |

À la fin d'un épisode, un compte à rebours propose l'épisode suivant (OK pour y aller tout de suite, Retour pour annuler).

---

## 3. Mettre à jour l'application (cas normal)

Aucune réinstallation n'est nécessaire. Tout se passe depuis le PC, dans le dossier du projet.

1. Modifier les fichiers de `src/` (jamais `docs/app.js` à la main : il est généré).
2. Lancer les tests :

   ```powershell
   node --test tests/core.test.js
   ```

3. Tester dans le navigateur :

   ```powershell
   node dev/server.js
   ```

   Puis ouvrir http://localhost:8787/dev/ (la lecture utilise `<video>` au lieu d'AVPlay).

4. Incrémenter la version dans `docs/version.json` (par exemple `1.0.0` devient `1.0.1`).
   **Sans cela, la TV ne télécharge rien.**

5. Reconstruire, valider et publier :

   ```powershell
   node build.js
   git add -A
   git commit -m "Version 1.0.1"
   git push
   ```

`node build.js` refuse les erreurs de syntaxe et les écritures `?.` et `??` (non acceptées par le projet).

### Côté TV

La mise à jour est appliquée :

- au prochain lancement de l'application (toast « Mise à jour X.Y appliquée ») ;
- ou tout de suite : **Paramètres → Rechercher une mise à jour**.

GitHub Pages peut mettre **1 à 10 minutes** à publier. Si la TV répond « déjà à jour », patienter puis réessayer.

---

## 4. Quand une réinstallation est obligatoire

Réinstaller la coquille est nécessaire si on modifie le dossier `shell/` :

- `config.xml` (identifiant, privilèges, version) ;
- l'icône `icon.png` ;
- `index.html` ou `loader.js` ;
- l'URL du code distant (dépôt ou compte GitHub changé).

Commande (remplacer `<IP_TV>` par l'adresse IP de la TV) :

```powershell
powershell -ExecutionPolicy Bypass -File shell\package.ps1 -Install -Tv <IP_TV>
```

Le script construit la coquille, la signe avec le profil de certificat `IPTVTV`, la copie sur la TV puis la lance. Le paquet est aussi écrit dans `build\MonIPTV.wgt`.

L'URL du code distant est lue dans `shell\remote-base.txt` (une ligne, l'adresse de la page GitHub Pages). On peut aussi la donner directement :

```powershell
powershell -ExecutionPolicy Bypass -File shell\package.ps1 -Install -Tv <IP_TV> -RemoteBase "https://benjaminroels-cloud.github.io/mon-iptv-tizen/"
```

Pour fabriquer le paquet sans l'installer, retirer `-Install -Tv <IP_TV>`.

### Données des profils

Les profils, favoris et progressions sont conservés tant que l'application n'est **pas désinstallée** : même identifiant d'application (`MonIPTV001.MonIPTV`) et même certificat. Si l'un des deux change, la TV peut effacer les données.
Dans ce cas, **faire une sauvegarde avant** (voir section 6).

### Préparer la TV (une seule fois)

1. Sur la TV : ouvrir **Apps**, taper **1-2-3-4-5** à la télécommande.
2. Passer **Developer mode** sur **ON** et saisir l'adresse IP du PC.
3. Redémarrer la TV.
4. Sur le PC, se connecter à la TV :

   ```powershell
   & "$env:USERPROFILE\tizen-studio\tools\sdb.exe" connect <IP_TV>:26101
   ```

### Particularités de ce PC

- Tizen Studio (ligne de commande) est installé dans `%USERPROFILE%\tizen-studio`, sans droits administrateur.
- Les outils Tizen se lancent avec `$env:__COMPAT_LAYER='RunAsInvoker'`. Le script `package.ps1` le fait déjà. Pour un outil lancé à la main :

  ```powershell
  $env:__COMPAT_LAYER = 'RunAsInvoker'
  ```

- Le gestionnaire de paquets Tizen ne fonctionne pas sur ce PC. Le Certificate Manager et l'extension Samsung ont été copiés à la main.
- Le Certificate Manager tourne avec Java 11 (`%USERPROFILE%\jdk11`, réglé dans `tools\certificate-manager\eclipse.ini`).
- GitHub CLI portable : `%USERPROFILE%\gh\bin\gh.exe`.

---

## 5. Renouveler le certificat

À faire quand le certificat expire, avec une nouvelle TV, ou après une réinstallation du PC.

1. Allumer la TV, mode développeur actif, TV connectée au PC :

   ```powershell
   & "$env:USERPROFILE\tizen-studio\tools\sdb.exe" connect <IP_TV>:26101
   ```

2. Lancer le Certificate Manager :

   ```powershell
   $env:__COMPAT_LAYER = 'RunAsInvoker'
   & "$env:USERPROFILE\tizen-studio\tools\certificate-manager\certificate-manager.exe"
   ```

3. Créer un nouveau profil (ou remplacer l'ancien) :
   - type **Samsung** ;
   - appareil : **TV** ;
   - nom du profil : **`IPTVTV`** (le script utilise ce nom).
4. Se connecter avec le **compte Samsung**.
5. Choisir le **DUID** de la TV connectée (il apparaît dans la liste des appareils).
6. Terminer l'assistant, puis **réinstaller** l'application (section 4).

Si le certificat change, faire une sauvegarde des profils avant la réinstallation.

---

## 6. Sauvegarder les profils

**Paramètres → Sauvegarde** :

- **Exporter (code)** : affiche un long texte à recopier ou à photographier.
- **Exporter vers un fichier** : écrit `iptv-sauvegarde.json` sur une clé USB si elle est branchée (sinon Documents ou Téléchargements de la TV).
- **Importer (code)** : coller le texte avec le clavier à l'écran.
- **Importer depuis un fichier** : relit `iptv-sauvegarde.json` (clé USB, puis Documents, puis Téléchargements).

Après un import, l'application se recharge toute seule.

La sauvegarde contient les profils, favoris, progressions, codes PIN et **les sources avec leurs identifiants IPTV**. La garder privée. Ne jamais la mettre dans le dépôt.

---

## 7. Problèmes connus

- **Formats vidéo (AVPlay)** : certains MKV avec des codecs audio non pris en charge n'ont pas de son. Les sous-titres intégrés ne sont pas toujours détectés par le lecteur de la TV.
- **Premier lancement** : il faut une connexion Internet. Sans cache, l'écran affiche « Connexion Internet requise au premier lancement ».
- **Stockage plein** : le code en cache et les données occupent le localStorage de la TV. Si le quota est atteint, le téléchargement d'une mise à jour échoue (« stockage plein ») et la TV garde l'ancienne version. Les gros catalogues sont aussi gardés en mémoire seulement dans ce cas.
- **Guide volumineux** : un fichier EPG (XMLTV) très gros est lent au premier chargement.
- **Cache GitHub Pages** : une mise à jour peut mettre 1 à 10 minutes à apparaître.
- **Mode développeur** : il se désactive parfois après une mise à jour du firmware de la TV. Le réactiver (Apps, 1-2-3-4-5) puis redémarrer la TV.
- **Certificat lié à la TV** : le certificat Samsung est lié au DUID de cette TV. Il ne fonctionne pas sur une autre.
- **Code en cache corrompu** : si l'application affiche « Erreur au démarrage », la relancer. Le cache est effacé et le code est retéléchargé au lancement suivant.
- **Réseau lent** : avec un cache présent, l'application démarre après 4 secondes d'attente maximum. La nouvelle version s'applique alors au lancement suivant.
- **Sauvegarde sur fichier** : elle dépend du dossier accessible sur la TV. Sinon, utiliser le code.

---

## 8. Structure du dépôt

```
iptv-tizen/
├── shell/        Coquille installée sur la TV (config.xml, index.html, loader.js, icon.png, package.ps1)
├── src/          Vrai code : core/, data/, player/, ui/, css/ et manifest.json (ordre de concaténation)
├── docs/         Publié par GitHub Pages : app.js, app.css (générés), version.json, test/
├── dev/          Banc d'essai navigateur (server.js)
├── tests/        Tests du cœur (core.test.js)
├── build.js      Assemble src/ vers docs/app.js et docs/app.css
├── ARCHITECTURE.md
└── CLAUDE.md
```

Pour les développeurs : [ARCHITECTURE.md](ARCHITECTURE.md) (modules, schéma de stockage) et [CLAUDE.md](CLAUDE.md) (règles de travail).

---

## 9. Données de démonstration

Dossier `docs/test/` :

- `demo.m3u` : playlist de démonstration avec des flux publics libres (Big Buck Bunny, Sintel, flux de test Mux et Apple).
- `demo_s2.m3u` : même playlist avec une saison supplémentaire. Elle sert à simuler une **nouvelle saison** et à tester la détection de nouveautés.
- `epg.xml` : guide des programmes de démonstration.

Pour les utiliser, ajouter une source M3U dans Paramètres → Sources avec l'adresse :

```
https://benjaminroels-cloud.github.io/mon-iptv-tizen/test/demo.m3u
```

Pour simuler une nouvelle saison, remplacer l'adresse de la source par `https://benjaminroels-cloud.github.io/mon-iptv-tizen/test/demo_s2.m3u`, puis lancer **Paramètres → Rafraîchir**.

Ces fichiers ne contiennent aucun identifiant et peuvent rester dans le dépôt.
