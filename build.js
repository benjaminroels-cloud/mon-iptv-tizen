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
// Publication : la version en ligne est d'abord sauvegardée dans docs/versions/<version>/ (retour : node rollback.js <version>)
if (!beta) {
  const cur = path.join(outDir, 'app.js');
  const m = fs.existsSync(cur) && /IPTV\.VERSION = "([^"]+)"/.exec(fs.readFileSync(cur, 'utf8').slice(0, 400));
  if (m && m[1] !== ver && !/-test\./.test(m[1])) {
    const dir = path.join(root, 'docs/versions', m[1]);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
      fs.copyFileSync(cur, path.join(dir, 'app.js'));
      fs.copyFileSync(path.join(outDir, 'app.css'), path.join(dir, 'app.css'));
      console.log('Sauvegarde de la version ' + m[1] + ' : docs/versions/' + m[1] + '/');
    }
    // On garde les 15 dernières sauvegardes
    const all = fs.readdirSync(path.join(root, 'docs/versions')).sort((a, b) => a.localeCompare(b, 'fr', { numeric: true }));
    all.slice(0, Math.max(0, all.length - 15)).forEach((v) => fs.rmSync(path.join(root, 'docs/versions', v), { recursive: true }));
  }
}
fs.writeFileSync(path.join(outDir, 'app.js'), js);
fs.writeFileSync(path.join(outDir, 'app.css'), css);
console.log('OK ' + path.relative(root, outDir) + '/app.js ' + js.length + ' o, app.css ' + css.length + ' o, version ' + ver);
