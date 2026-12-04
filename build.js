// Concatène src/ → docs/app.js + docs/app.css selon src/manifest.json
'use strict';
const fs = require('fs');
const path = require('path');
const root = __dirname;
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'src/manifest.json'), 'utf8'));
const ver = JSON.parse(fs.readFileSync(path.join(root, 'docs/version.json'), 'utf8')).version;

let js = '/* IPTV ' + ver + ' — généré par build.js, ne pas éditer */\nwindow.IPTV = window.IPTV || {};\nIPTV.VERSION = ' + JSON.stringify(ver) + ';\n';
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
fs.writeFileSync(path.join(root, 'docs/app.js'), js);
fs.writeFileSync(path.join(root, 'docs/app.css'), css);
console.log('OK docs/app.js ' + js.length + ' o, docs/app.css ' + css.length + ' o, version ' + ver);
