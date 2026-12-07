// Met à jour la version publique (APK vendu, chargé depuis docs/public/) avec la version de la maison déjà validée.
// Les TV de la maison (Samsung + Chromecast) lisent docs/ ; l'APK public (android\build.ps1 -Public) lit docs/public/.
// Usage : `node publish-public.js` (copie la version en ligne de docs/) ou `node publish-public.js 1.2.40`
// (copie une sauvegarde de docs/versions/), puis git push.
'use strict';
const fs = require('fs');
const path = require('path');
const root = __dirname;
const docs = path.join(root, 'docs');
const out = path.join(docs, 'public');

const want = process.argv[2];
const src = want ? path.join(docs, 'versions', want) : docs;
if (!fs.existsSync(path.join(src, 'app.js'))) { console.error('Version introuvable : ' + src); process.exit(1); }
const js = fs.readFileSync(path.join(src, 'app.js'), 'utf8');
const m = /IPTV\.VERSION = "([^"]+)"/.exec(js.slice(0, 400));
if (!m || /-test\./.test(m[1])) { console.error('Pas une version stable : ' + (m ? m[1] : '?')); process.exit(1); }
const ver = m[1];

fs.mkdirSync(out, { recursive: true });
const prev = fs.existsSync(path.join(out, 'version.json')) ? JSON.parse(fs.readFileSync(path.join(out, 'version.json'), 'utf8')).version : null;
fs.writeFileSync(path.join(out, 'app.js'), js);
fs.copyFileSync(path.join(src, 'app.css'), path.join(out, 'app.css'));
// Même structure que docs/version.json (minShell compris) : le chargeur télécharge si le numéro change
const vj = JSON.parse(fs.readFileSync(path.join(docs, 'version.json'), 'utf8'));
vj.version = ver;
fs.writeFileSync(path.join(out, 'version.json'), JSON.stringify(vj, null, 1).replace(/\n\s*/g, ' ') + '\n');
// Fichiers chargés par l'appli à côté de son code (logo, avatars illustrés, playlist de démo)
['logo.png', 'logo-mark.png'].forEach((f) => fs.copyFileSync(path.join(docs, f), path.join(out, f)));
['avatars', 'test'].forEach((d) => fs.cpSync(path.join(docs, d), path.join(out, d), { recursive: true }));
console.log('Version publique : ' + (prev || 'aucune') + ' → ' + ver + ' (docs/public/). Reste : git push');
