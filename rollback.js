// Retour à une version sauvegardée : node rollback.js 1.2.22   (sans argument : liste des sauvegardes)
// Remet docs/versions/<version>/ en ligne sous un nouveau numéro (les TV ne téléchargent que si le numéro change), puis git push.
'use strict';
const fs = require('fs');
const path = require('path');
const root = __dirname;
const vdir = path.join(root, 'docs/versions');
const want = process.argv[2];
const list = fs.existsSync(vdir) ? fs.readdirSync(vdir).sort((a, b) => a.localeCompare(b, 'fr', { numeric: true })) : [];
if (!want) { console.log('Sauvegardes : ' + (list.join(', ') || 'aucune')); process.exit(0); }
if (list.indexOf(want) < 0) { console.error('Pas de sauvegarde ' + want + ' (disponibles : ' + list.join(', ') + ')'); process.exit(1); }

const vfile = path.join(root, 'docs/version.json');
const info = JSON.parse(fs.readFileSync(vfile, 'utf8'));
const cur = info.version;
// Sauvegarde de la version en ligne avant de la remplacer
const curDir = path.join(vdir, cur);
if (!fs.existsSync(curDir)) {
  fs.mkdirSync(curDir, { recursive: true });
  ['app.js', 'app.css'].forEach((f) => fs.copyFileSync(path.join(root, 'docs', f), path.join(curDir, f)));
}
const p = cur.split('.').map(Number);
p[2] += 1;
const next = p.join('.');
const js = fs.readFileSync(path.join(vdir, want, 'app.js'), 'utf8').replace(/IPTV\.VERSION = "[^"]+"/, 'IPTV.VERSION = ' + JSON.stringify(next));
fs.writeFileSync(path.join(root, 'docs/app.js'), js);
fs.copyFileSync(path.join(vdir, want, 'app.css'), path.join(root, 'docs/app.css'));
info.version = next;
fs.writeFileSync(vfile, JSON.stringify(info, null, 1).replace(/\n\s*/g, ' ').replace('{ ', '{ ') + '\n');
console.log('En ligne : contenu de la ' + want + ' sous le numéro ' + next + ' (après git push). Attention : src/ contient toujours le code récent.');
