// Met à jour la version publique (APK vendu) avec la version de la maison déjà validée.
// Les TV de la maison (Samsung + Chromecast) lisent docs/ ; l'APK public (android\build.ps1 -Public) lit https://moniptv.github.io/
// (dépôt moniptv/moniptv.github.io, cloné à côté de ce dépôt : ..\moniptv.github.io). Aucune adresse publique ne contient le nom du vendeur.
// Le site public = site/ (page de vente, informations légales, tv.apk) + le code de l'appli.
// Usage : `node publish-public.js` (copie la version en ligne de docs/) ou `node publish-public.js 1.2.40`
// (copie une sauvegarde de docs/versions/) : copie, commit et push du site public.
'use strict';
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const root = __dirname;
const docs = path.join(root, 'docs');
const out = path.join(root, '..', 'moniptv.github.io');
if (!fs.existsSync(path.join(out, '.git'))) { console.error('Clone absent : gh repo clone moniptv/moniptv.github.io ' + out); process.exit(1); }

const want = process.argv[2];
const src = want ? path.join(docs, 'versions', want) : docs;
if (!fs.existsSync(path.join(src, 'app.js'))) { console.error('Version introuvable : ' + src); process.exit(1); }
const js = fs.readFileSync(path.join(src, 'app.js'), 'utf8');
const m = /IPTV\.VERSION = "([^"]+)"/.exec(js.slice(0, 400));
if (!m || /-test\./.test(m[1])) { console.error('Pas une version stable : ' + (m ? m[1] : '?')); process.exit(1); }
const ver = m[1];

// Code publié : la licence est exigée quoi que fasse la coquille (un APK sans le drapeau « public » ne contourne plus le contrôle)
const FORCE = "if (window.SHELL_EDITION === 'public') return true;";
if (js.split(FORCE).length !== 2) { console.error('Repère de licence introuvable (src/core/license.js) : publication annulée.'); process.exit(1); }
const pubJs = js.replace(FORCE, 'return true;');
const cssTxt = fs.readFileSync(path.join(src, 'app.css'), 'utf8');

// Signature ECDSA P-256 du code (clé privée hors dépôts) : la coquille de l'APK public n'exécute que du code signé (android/.../CodeSig.java)
const crypto = require('crypto');
const keyFile = process.env.MONIPTV_SIGN_KEY || path.join(process.env.USERPROFILE || process.env.HOME || '.', '.moniptv-sign', 'private.pem');
if (!fs.existsSync(keyFile)) { console.error('Clé de signature absente : ' + keyFile + ' (publication annulée, les APK publics refuseraient ce code).'); process.exit(1); }
const sha = (t) => crypto.createHash('sha256').update(Buffer.from(t, 'utf8')).digest('hex');
const sig = crypto.sign('sha256', Buffer.from(ver + '\n' + sha(pubJs) + '\n' + sha(cssTxt), 'utf8'), crypto.createPrivateKey(fs.readFileSync(keyFile))).toString('base64');

const prev = fs.existsSync(path.join(out, 'version.json')) ? JSON.parse(fs.readFileSync(path.join(out, 'version.json'), 'utf8')).version : null;
fs.writeFileSync(path.join(out, 'app.js'), pubJs);
fs.writeFileSync(path.join(out, 'app.css'), cssTxt);
// Même structure que docs/version.json (minShell compris) : le chargeur télécharge si le numéro change
const vj = JSON.parse(fs.readFileSync(path.join(docs, 'version.json'), 'utf8'));
vj.version = ver;
vj.sig = sig;
fs.writeFileSync(path.join(out, 'version.json'), JSON.stringify(vj, null, 1).replace(/\n\s*/g, ' ') + '\n');
// Fichiers chargés par l'appli à côté de son code (logo, avatars illustrés, playlist de démo, relais des bandes-annonces)
['logo.png', 'logo-mark.png', 'trailer.html'].forEach((f) => fs.copyFileSync(path.join(docs, f), path.join(out, f)));
['avatars', 'test'].forEach((d) => fs.cpSync(path.join(docs, d), path.join(out, d), { recursive: true }));
// Page de vente, informations légales, APK
fs.cpSync(path.join(root, 'site'), out, { recursive: true });
fs.writeFileSync(path.join(out, '.nojekyll'), '');

const git = (c) => execSync('git ' + c, { cwd: out, stdio: 'inherit' });
git('add -A');
try { git('commit -q -m "Version ' + ver + '"'); } catch (e) { console.log('Rien de nouveau à publier.'); }
git('push -q origin HEAD:main');
console.log('Version publique : ' + (prev || 'aucune') + ' → ' + ver + ' (https://moniptv.github.io/)');
