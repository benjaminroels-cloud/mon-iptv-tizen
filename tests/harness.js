'use strict';
// Faux environnement navigateur + chargement des modules src/ (hors UI/lecteur/app)
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const SRC = path.join(ROOT, 'src');
const DOCS_TEST = path.join(ROOT, 'docs', 'test');

class FakeStorage {
  constructor() { this._m = new Map(); }
  get length() { return this._m.size; }
  key(i) { return Array.from(this._m.keys())[i] === undefined ? null : Array.from(this._m.keys())[i]; }
  getItem(k) { return this._m.has(k) ? this._m.get(k) : null; }
  setItem(k, v) { this._m.set(String(k), String(v)); }
  removeItem(k) { this._m.delete(k); }
  clear() { this._m.clear(); }
}

function manifestFiles() {
  const m = JSON.parse(fs.readFileSync(path.join(SRC, 'manifest.json'), 'utf8')).js;
  const out = [];
  for (const f of m) {
    if (f === 'ui/nav.js' || f === 'ui/components.js' || f.startsWith('ui/screens/') ||
        f.startsWith('player/') || f === 'app.js') break; // on s'arrête avant
    out.push(f);
  }
  return out;
}

function setup() {
  global.window = global;
  global.IPTV = {};
  global.localStorage = new FakeStorage();
  delete global.indexedDB; // absent : catalog.idb doit se replier
  global.document = { body: { classList: { toggle() {} } }, createElement() { return { classList: { add() {} }, style: {}, setAttribute() {}, appendChild() {}, addEventListener() {} }; }, createTextNode(t) { return { t }; } };
  global.XMLHttpRequest = global.XMLHttpRequest || class { open() {} send() { this.onerror && this.onerror(); } };
}

function fresh() {
  setup();
  for (const f of manifestFiles()) {
    vm.runInThisContext(fs.readFileSync(path.join(SRC, f), 'utf8'), { filename: path.join(SRC, f) });
  }
  return global.IPTV;
}

function readTest(name) { return fs.readFileSync(path.join(DOCS_TEST, name), 'utf8'); }

// Construit l'objet attendu par catalog._setData (parsers.movies -> movie)
function toCatalogData(r) {
  return { live: r.live, movie: r.movies, series: r.series, categories: r.categories,
    epgUrls: r.epgUrl ? [r.epgUrl] : [], loadedAt: Date.now() };
}

function loadDemo(file, sid) {
  const r = global.IPTV.parsers.m3u(readTest(file || 'demo.m3u'), sid || 's1');
  global.IPTV.catalog._setData(toCatalogData(r));
  return r;
}

const tick = () => new Promise((r) => setTimeout(r, 0));

module.exports = { fresh, readTest, toCatalogData, loadDemo, tick, manifestFiles, FakeStorage };
