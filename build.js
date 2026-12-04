// Concatène src/ → docs/app.js + docs/app.css selon src/manifest.json
'use strict';
const fs = require('fs');
const path = require('path');
const root = __dirname;
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'src/manifest.json'), 'utf8'));
// `node build.js --beta` : version de test dans docs/beta/ (chargée seulement si « Version de test » est activée sur la TV)
const beta = process.argv.includes('--beta');
const outDir = path.join(root, beta ? 'docs/beta' : 'docs');
let ver = JSON.parse(fs.readFileSync(path.join(root, 'docs/version.json'), 'utf8')).version;
if (beta) ver += '-test.' + new Date().toISOString().slice(5, 16).replace(/[-:T]/g, '');

let js = '/* IPTV ' + ver + ' — généré par build.js, ne pas éditer */\nwindow.IPTV = window.IPTV || {};\nIPTV.VERSION = ' + JSON.stringify(ver) + ';\n' +
  (beta ? 'IPTV.BETA = true;\n' : '');
for (const f of manifest.js) {
  js += '\n/* ---- ' + f + ' ---- */\n' + fs.readFileSync(path.join(root, 'src', f), 'utf8') + '\n';
}
let css = '';
for (const f of manifest.css) {
  css += '\n/* ---- ' + f + ' ---- */\n' + fs.readFileSync(path.join(root, 'src', f), 'utf8') + '\n';
}
// Garde-fou ES2017 : Tizen 7 OK, mais on refuse ?. et ?? pour rester compatible
const bad = js.match(/[^?]\?\.[a-zA-Z_$\[(]|\?\?[^?]/);
if (bad) { console.error('Syntaxe interdite (?. ou ??) près de : ' + bad[0]); process.exit(1); }
try { new Function(js); } catch (e) { console.error('Erreur de syntaxe JS : ' + e.message); process.exit(1); }
if (!fs.existsSync(outDir)) fs.mkdirSync(outDir);
fs.writeFileSync(path.join(outDir, 'app.js'), js);
fs.writeFileSync(path.join(outDir, 'app.css'), css);
console.log('OK ' + path.relative(root, outDir) + '/app.js ' + js.length + ' o, app.css ' + css.length + ' o, version ' + ver);
