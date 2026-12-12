# ARCHITECTURE — IPTV Tizen (Samsung QE75Q60C, Tizen 7)

## 1. Vue d'ensemble

```
TV (installé une fois)                GitHub Pages (mis à jour par git push)
┌──────────────────────────┐          ┌──────────────────────────────┐
│ shell/index.html         │  fetch   │ docs/version.json            │
│ shell/loader.js ─────────┼────────▶ │ docs/app.js   (bundle)       │
│ config.xml               │          │ docs/app.css                 │
│ $WEBAPIS/webapis.js      │          │ docs/assets/avatars/*.svg    │
└──────────────────────────┘          └──────────────────────────────┘
        │ cache localStorage: shell.code.v / shell.code.js / shell.code.css
        ▼
   window.IPTV (app.js) démarre via IPTV.boot({version, updated, remoteBase})
```

### Coquille (shell/)
1. Charge `$WEBAPIS/webapis/webapis.js` (AVPlay, productinfo) et `tizen` (télécommande).
2. `loader.js` : `GET <BASE>/version.json?t=<now>` (timeout 6 s).
   - `version.json` = `{ "version": "1.0.0", "js": "app.js", "css": "app.css", "minShell": 1 }`
   - Si version ≠ cache → télécharge js + css (`?v=<version>`), stocke dans localStorage, `updated=true`.
   - Si réseau KO → utilise le cache. Si pas de cache → écran « Connexion requise au premier lancement ».
3. Injecte `<style>` + `<script>` (texte), puis appelle `IPTV.boot({version, updated, remoteBase, shellVersion})`.
4. Si `updated` et une version précédente existait → toast « Mise à jour X.Y appliquée ».
5. `window.SHELL.checkUpdate()` exposé pour le bouton « Rechercher une mise à jour » (renvoie Promise<{version, updated}>; si mis à jour → `location.reload()`).

### Code distant (src/ → docs/app.js)
Pas de bundler : `build.js` (Node) concatène `src/**/*.js` dans l'ordre de `src/manifest.json` et `src/css/*.css`, écrit `docs/app.js`, `docs/app.css`. Chaque fichier est un module IIFE qui s'attache à `window.IPTV`.
ES2017 max (Chromium 94 sur Tizen 7, mais on reste prudent : pas d'optional chaining `?.`, pas de `??`).

## 2. Modules (namespace `IPTV`)

| Module | Fichier | Responsable | Rôle |
|---|---|---|---|
| `IPTV.store` | src/core/store.js | Opus | Stockage versionné + migrations |
| `IPTV.bus` | src/core/bus.js | Opus | `on(evt, fn)`, `off`, `emit(evt, data)` |
| `IPTV.util` | src/core/util.js | Opus | `el()`, `fmtTime()`, `norm()` (minuscules sans accents), `uid()`, `fetchText(url, ms)`, `fetchJSON` |
| `IPTV.parsers` | src/data/parsers.js | Opus | M3U, XMLTV |
| `IPTV.xtream` | src/data/xtream.js | Opus | API Xtream |
| `IPTV.catalog` | src/data/catalog.js | Opus | Agrégation des sources, cache, rafraîchissement |
| `IPTV.epg` | src/data/epg.js | Opus | Programmes par chaîne |
| `IPTV.profiles` | src/core/profiles.js | Opus | CRUD profils, profil courant, PIN |
| `IPTV.watch` | src/core/watch.js | Opus | Progression, statut vu/en cours, badges |
| `IPTV.newcontent` | src/core/newcontent.js | Opus | Détection nouvelles saisons/épisodes |
| `IPTV.reco` | src/core/reco.js | Opus | Recommandations |
| `IPTV.kids` | src/core/kids.js | Opus (+mots-clés Haiku) | Filtre catégories enfant |
| `IPTV.player` | src/player/player.js | Opus | AVPlay + overlay |
| `IPTV.i18n` | src/ui/strings.js | Haiku | `t(key, vars)` textes FR |
| `IPTV.avatars` | src/ui/avatars.js | Haiku | `list()` → [{id, svg}] |
| `IPTV.nav` | src/ui/nav.js | Sonnet | Focus spatial, touches |
| `IPTV.ui` | src/ui/*.js | Sonnet | Écrans, composants, popups |
| `IPTV.app` | src/app.js | Opus | `IPTV.boot()`, routeur d'écrans |

### 2.1 Contrats

**store**
```
store.get(key, def)  store.set(key, val)  store.del(key)
store.SCHEMA_VERSION  store.migrate()   // appelé au boot, idempotent
store.exportAll() -> string (JSON)   store.importAll(str) -> bool
```
Clés localStorage préfixées `iptv.`. Gros volumes (catalogue) : `store.setBig/getBig` (localStorage, compressé simple JSON, try/catch quota → fallback mémoire).

**catalog**
```
catalog.sources() -> Source[]             catalog.saveSources(Source[])
catalog.load({force}) -> Promise<void>    // cache d'abord, puis refresh réseau si > 6 h ou force
catalog.live()   -> Item[]   catalog.movies() -> Item[]   catalog.series() -> Item[]
catalog.categories(kind) -> Category[]    // kind: 'live'|'movie'|'series'
catalog.byId(id) -> Item
catalog.seriesInfo(id) -> Promise<SeriesInfo>   // saisons/épisodes (Xtream: get_series_info; M3U: regroupement SxxEyy)
catalog.vodInfo(id) -> Promise<Item>            // enrichit genre/acteurs/réal/note
catalog.search(q) -> {live, movies, series, programs}
bus: 'catalog:updated'
```
**epg**
```
epg.load() -> Promise   epg.now(channel) -> Prog|null   epg.next(channel) -> Prog|null
epg.range(channel, fromMs, toMs) -> Prog[]   epg.search(q) -> [{prog, channel}]
```
**profiles**
```
profiles.list()  profiles.get(id)  profiles.create({name, avatar, type, pin}) -> Profile
profiles.update(id, patch)  profiles.remove(id)
profiles.current() -> Profile|null   profiles.select(id)
profiles.checkPin(id, pin)   profiles.parentPin.isSet()/set(pin)/check(pin)
profiles.toggleFav(itemId)  profiles.isFav(itemId)  profiles.favs() -> itemId[]
```
**watch** (profil courant implicite)
```
watch.setProgress(itemId, posSec, durSec, meta)   // meta: {kind, seriesId, season, episode, title}
watch.get(itemId) -> {pos, dur, updated, done}|null
watch.status(itemId) -> 'done'|'progress'|'none'           // done: pos>=90% ou dur-pos<300
watch.seriesStatus(seriesId, episodeIds[]) -> 'done'|'progress'|'none'
                                       // sans liste : épisodes connus via newcontent.knownEpisodes
watch.mark(itemId, done:boolean, meta)   watch.markMany(episodes[], done)
watch.resumePos(itemId) -> sec
watch.continueList() -> [{itemId, ...}] trié par updated desc (statut progress, 1 par série)
watch.history() -> [{itemId, updated, done}]   watch.watchedSeries() -> {seriesId: updated}
watch.lastChannel() / setLastChannel(id) / prevChannel() / setPrevChannel(id)
```
**newcontent**
```
newcontent.scan() -> Promise<Alert[]>   // séries regardées du profil (max 40, 3 requêtes en parallèle)
newcontent.alerts() -> Alert[]          // {key, seriesId, title, type:'season'|'episode', season, episodeId, newIds[]}
newcontent.pending() / markShown(alerts)  // alertes pas encore montrées en pop-up
newcontent.ribbon(seriesId) -> 'season'|'episode'|null
newcontent.seasonRibbon(seriesId, season)  newcontent.isNewEpisode(episodeId)
newcontent.knownEpisodes(seriesId) -> id[]|null
newcontent.onEpisodeStarted(seriesId, season, episodeId)  // lève l'alerte dont newIds contient l'épisode
newcontent.ensureBaseline(seriesId)     // mémorise la référence à la 1re lecture/marquage
```
**app**
```
app.enterProfile(id)  app.leaveProfile()  app.afterSetup()  app.demoUrl()
app.checkNewContent()  app.exportToFile()  app.importFromFile()
```
**genres** (styles « Mes goûts », src/core/genres.js)
```ngenres.list() -> [{id, label, kw[]}]   genres.match(item) -> [id]   // mots-clés en mot entier sur genres + nom de catégorie
profiles.likes(id?) -> [id]   profiles.setLikes(id, ids)
```
**reco**
```
reco.recommended(n) -> Item[]
reco.becauseYouWatched(maxRows) -> [{title, items}]
reco.recentlyAdded(n) -> Item[]
```
**player**
```
player.play(item, {list, index, resume}) // list = chaînes pour zapping / épisodes pour suivant
player.stop()  player.isOpen()
bus: 'player:closed'
```
**nav** (Sonnet)
```
nav.KEYS  // codes: LEFT 37 UP 38 RIGHT 39 DOWN 40 ENTER 13 BACK 10009 RED 403 GREEN 404 YELLOW 405 BLUE 406 CH_UP 427 CH_DOWN 428 0-9 48-57 PLAY 415 PAUSE 19 PLAYPAUSE 10252 STOP 413 FF 417 RW 412 INFO 457
nav.register() // tizen.tvinputdevice.registerKey sur toutes les touches utiles
nav.push(layer)  nav.pop()  // pile de couches; layer = {root, onKey(e)->bool, onBack()}
nav.focus(el)   // éléments focusables: [data-focus]; flèches = déplacement spatial dans la couche du dessus
nav.longPress   // OK maintenu > 600 ms → événement 'longok' sur l'élément
```
**ui** (Sonnet)
```
ui.toast(text)  ui.popup({title, body, buttons:[{label, action}], list}) -> Promise
ui.pinPrompt(title) -> Promise<string|null>
ui.keyboard(initial) -> Promise<string|null>  (clavier à l'écran)
ui.screens: profiles, profileEdit, home, live, movies, series, detail, guide, search, settings
ui.show(name, params)   ui.back()
ui.poster(item, opts) -> HTMLElement   // inclut badges via IPTV.watch / IPTV.newcontent
```

## 3. Modèles de données

```
Source   {id, name, type:'m3u'|'xtream', url?, server?, username?, password?, epgUrl?, enabled}
Category {id, kind, name, sourceId}
Item     {id, kind:'live'|'movie'|'series'|'episode', sourceId, name, logo, categoryId,
          url?, num?, epgId?, added?(ms), rating?, year?, genres?[], cast?[], director?,
          plot?, ext?, streamId?, seriesId?}
SeriesInfo {seriesId, seasons:[{num, episodes:[Item(kind:'episode', season, episode, dur?)]}]}
Prog     {start, stop (ms), title, desc}
Profile  {id, name, avatar, type:'adult'|'kid', pin|null, likes:[genreId], created}   // likes depuis le schéma 2
```
`Item.id` = `${sourceId}:${kind}:${streamId|hash(url)}` — stable entre rafraîchissements.

## 4. Schéma de stockage (SCHEMA_VERSION = 2)

| Clé | Contenu |
|---|---|
| `iptv.schema` | entier |
| `iptv.sources` | Source[] (identifiants : uniquement ici, sur la TV) |
| `iptv.parentPin` | string\|null |
| `iptv.settings` | {hiddenCats:{kind:[catId]}, catOrder:{kind:[catId]}, kidCats:[catId]\|null, refreshHours:24, aspect:'auto'} |
| `iptv.profiles` | Profile[] |
| `iptv.lastProfile` | id |
| `iptv.p.<pid>.watch` | {itemId: {pos, dur, updated, done, kind, seriesId, season, episode, title}} |
| `iptv.p.<pid>.favs` | itemId[] |
| `iptv.p.<pid>.lastChannel` | itemId |
| `iptv.p.<pid>.prevChannel` | itemId (touche BLEU / PRE-CH) |
| `iptv.p.<pid>.seriesState` | {seriesId: {seasons:[n], counts:{n:nb}, ids:[episodeId], checked}} |
| `iptv.p.<pid>.alerts` | Alert[] (ruban actif tant que non résolu) |
| `iptv.p.<pid>.alertsShown` | [alertKey] déjà montrées en pop-up |

Cache reconstructible (**IndexedDB** `iptv-cache`, magasin `kv`, hors localStorage pour ne pas saturer son quota de ~5 Mo) :

| Clé | Contenu |
|---|---|
| `catalog` | catalogue de toutes les sources + date de rafraîchissement |
| `epg` | EPG compact fenêtre -6 h / +30 h |
| `series.<id>` | SeriesInfo |

Dans localStorage, seul `shell.code.*` (code de l'app, géré par la coquille) n'est pas une donnée utilisateur.

Migrations : v1 = création ; v2 = `likes:[]` sur chaque profil, `refreshHours` 6 → 24 (mise à jour quotidienne).

Règles :
- Le cache IndexedDB (et d'anciennes clés `iptv.cache.*`) peut être effacé à tout moment ; tout le reste est **donnée utilisateur** et ne doit jamais être supprimé sans migration.
- Toute modification de format : incrémenter `SCHEMA_VERSION` et ajouter `MIGRATIONS[n]` (fonction `n-1 → n`) dans store.js. Une sauvegarde `iptv.backup.v<n-1>` est écrite avant migration.

## 5. Flux de démarrage
`boot` → `store.migrate()` → `nav.register()` → toast MAJ → si aucune source/PIN parent → assistant de première configuration (PIN parent puis source) → `catalog.load()` (cache immédiat) → écran Profils → sélection (PIN si défini) → `newcontent.scan()` → pop-up nouvelles saisons → Accueil.

## Club de foot favori (1.2.70)
- `profile.club` = id ESPN du club (null = aucun) ; migration 3 : PSG (160) pour « Ben » et « Liham ». Sélecteur : `ui.pickClub` (profil → Club de foot favori, et « Mes goûts »).
- `src/data/football.js` : calendrier via l'API publique ESPN (sans clé, `/sports/soccer/all/teams/{id}/schedule`), cache `cache.football.<club>`, rafraîchissement 6 h / 15 min le jour du match / 1 min en match, heures de Bruxelles (Intl). Chaîne : EPG de la playlist, sinon table `src/data/football-config.js` (surcharge : `settings.footballBroadcasters`), jamais de chaîne au hasard.
- UI : `src/ui/match.js` (tuile, carte « Match du jour », fiche, sélecteur) ; rangée « [Club] — Prochains matchs » et carte en tête des recommandations dans `ui/screens/home.js`.
- Tests : `node --test tests/core.test.js tests/football.test.js`.
