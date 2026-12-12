'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const H = require('./harness');

const names = (l) => l.map((x) => x.name);

// ---------------------------------------------------------------- 1. parsers.m3u
test('parsers.m3u demo.m3u : live / films / séries', () => {
  const I = H.fresh();
  const r = I.parsers.m3u(H.readTest('demo.m3u'), 's1');
  assert.equal(r.live.length, 6);
  assert.equal(r.movies.length, 8);
  assert.equal(r.series.length, 2);
  assert.equal(r.epgUrl, 'epg.xml');
  assert.deepEqual(r.live.map((c) => c.num), [1, 2, 3, 4, 5, 6]);
  assert.equal(r.live[0].name, 'Démo Info');
  assert.equal(r.live[0].epgId, 'demo1');
  assert.equal(r.live[0].kind, 'live');
  const catNames = (k) => r.categories.filter((c) => c.kind === k).map((c) => c.name).sort();
  assert.deepEqual(catNames('live'), ['Documentaires', 'Info', 'Jeunesse', 'Sport']);
  assert.deepEqual(catNames('movie'), ['Films | Action', 'Films | Animation', 'Films | Science-fiction', 'Films Enfants'].sort());
  assert.deepEqual(catNames('series'), ['Séries | Animation', 'Séries | Documentaires']);
  const lapin = r.movies.find((m) => m.name.startsWith('Le Lapin'));
  assert.equal(lapin.year, 2008);
  assert.deepEqual(lapin.genres, ['Animation']);
});

test('parsers.m3u : regroupement des épisodes SxxEyy', () => {
  const I = H.fresh();
  const r = I.parsers.m3u(H.readTest('demo.m3u'), 's1');
  const pixel = r.series.find((s) => s.name === 'Les Aventures de Pixel');
  const planete = r.series.find((s) => s.name === 'Planète Bleue');
  assert.ok(pixel && planete);
  assert.equal(pixel._episodes.length, 3);
  assert.equal(planete._episodes.length, 2);
  const info = I.parsers.seriesInfoFromEpisodes(pixel.id, pixel._episodes);
  assert.equal(info.seasons.length, 1);
  assert.deepEqual(info.seasons[0].episodes.map((e) => e.episode), [1, 2, 3]);
  assert.ok(pixel._episodes.every((e) => e.seriesId === pixel.id && e.season === 1 && e.kind === 'episode'));
});

test('parsers.m3u demo_s2.m3u : saison 2 et nouvel épisode', () => {
  const I = H.fresh();
  const r = I.parsers.m3u(H.readTest('demo_s2.m3u'), 's1');
  assert.equal(r.live.length, 6);
  assert.equal(r.movies.length, 8);
  assert.equal(r.series.length, 2);
  const pixel = r.series.find((s) => s.name === 'Les Aventures de Pixel');
  const planete = r.series.find((s) => s.name === 'Planète Bleue');
  assert.equal(pixel._episodes.length, 5);
  assert.equal(planete._episodes.length, 3);
  const info = I.parsers.seriesInfoFromEpisodes(pixel.id, pixel._episodes);
  assert.deepEqual(info.seasons.map((s) => s.num), [1, 2]);
  assert.equal(r.epgUrl, 'epg.xml');
});

test("parsers.m3u : les ids d'épisodes sont uniques (dans une série et entre séries)", () => {
  const I = H.fresh();
  const r = I.parsers.m3u(H.readTest('demo_s2.m3u'), 's1');
  const all = [];
  r.series.forEach((s) => s._episodes.forEach((e) => all.push(e.id)));
  assert.equal(new Set(all).size, all.length, "ids d'épisodes dupliqués : " + all.length + ' épisodes, ' + new Set(all).size + ' ids');
});

test('parsers.m3u : cas limites (vide, url-tvg multiple, EXTGRP, tvg-chno absent)', () => {
  const I = H.fresh();
  const e = I.parsers.m3u('', 'x');
  assert.deepEqual([e.live.length, e.movies.length, e.series.length, e.epgUrl], [0, 0, 0, null]);
  const t = '#EXTM3U url-tvg="http://a/1.xml,http://b/2.xml"\r\n#EXTINF:-1 group-title="G",Chaine A\r\nhttp://x/a.m3u8\r\n#EXTINF:-1,Chaine B\r\n#EXTGRP:Sport\r\nhttp://x/b.m3u8\r\n';
  const r = I.parsers.m3u(t, 'x');
  assert.equal(r.epgUrl, 'http://a/1.xml');
  assert.deepEqual(r.live.map((c) => c.num), [1, 2]);
  assert.equal(r.live[1].name, 'Chaine B');
  assert.equal(r.categories.find((c) => c.name === 'Sport').kind, 'live');
});

// ---------------------------------------------------------------- 2. parsers.xmltv
test('parsers.xmltvDate gère les fuseaux', () => {
  const I = H.fresh();
  const d = I.parsers.xmltvDate;
  assert.equal(d('20261203200000 +0100'), Date.UTC(2026, 11, 3, 19, 0, 0));
  assert.equal(d('20261203200000 -0500'), Date.UTC(2026, 11, 4, 1, 0, 0));
  assert.equal(d('20261203200000'), Date.UTC(2026, 11, 3, 20, 0, 0));
  assert.equal(d('garbage'), 0);
});

test('parsers.xmltv sur docs/test/epg.xml', () => {
  const I = H.fresh();
  const r = I.parsers.xmltv(H.readTest('epg.xml'));
  assert.equal(Object.keys(r.channels).length, 6);
  assert.equal(r.channels.demo1, 'Démo Info');
  assert.equal(Object.keys(r.progs).length, 6);
  const p = r.progs.demo1;
  assert.equal(p.length, 168);
  assert.equal(p[0].title, 'Reportage spécial');
  assert.equal(p[0].start, Date.UTC(2026, 11, 2, 23, 0, 0)); // 00:00 +0100 = 23:00 UTC la veille
  assert.equal(p[0].stop - p[0].start, 3600000);
  assert.ok(p[0].desc.includes('Immersion'));
  for (let i = 1; i < p.length; i++) assert.ok(p[i].start >= p[i - 1].start, 'tri');
});

test('parsers.xmltv : tri, filtre fenêtre, filtre ids, entités', () => {
  const I = H.fresh();
  const r0 = I.parsers.xmltv(H.readTest('epg.xml'));
  const base = r0.progs.demo1[10].start;
  const r = I.parsers.xmltv(H.readTest('epg.xml'), { from: base, to: base + 2 * 3600000, ids: { demo2: true } });
  assert.deepEqual(Object.keys(r.progs), ['demo2']);
  assert.ok(r.progs.demo2.length >= 2 && r.progs.demo2.length <= 4, 'taille fenêtre ' + r.progs.demo2.length);
  r.progs.demo2.forEach((x) => assert.ok(x.stop >= base && x.start <= base + 2 * 3600000));
  const xml = '<tv><programme start="20261203210000 +0000" stop="20261203220000 +0000" channel="c"><title>B &amp; B</title></programme>' +
    '<programme start="20261203200000 +0000" stop="20261203210000 +0000" channel="c"><title><![CDATA[A]]></title></programme></tv>';
  const o = I.parsers.xmltv(xml);
  assert.deepEqual(o.progs.c.map((x) => x.title), ['A', 'B & B']);
});

test('epg.now/next/range avec données parsées', () => {
  const I = H.fresh();
  const r = I.parsers.xmltv(H.readTest('epg.xml'));
  I.epg._set(r.progs);
  const ch = { epgId: 'demo1' };
  const t = r.progs.demo1[5].start + 1000;
  assert.equal(I.epg.now(ch, t).title, r.progs.demo1[5].title);
  assert.equal(I.epg.next(ch, t).start, r.progs.demo1[6].start);
  assert.equal(I.epg.range(ch, t, t + 2 * 3600000).length, 3);
  assert.equal(I.epg.now({ epgId: 'inconnu' }, t), null);
});

// ---------------------------------------------------------------- util / bus / catalog.idb
test('util : norm, hash, fmtTime', () => {
  const I = H.fresh();
  assert.equal(I.util.norm('  Été Å Dessins Animés '), 'ete a dessins animes');
  assert.equal(I.util.hash('abc'), I.util.hash('abc'));
  assert.notEqual(I.util.hash('abc'), I.util.hash('abd'));
  assert.equal(I.util.fmtTime(3723), '1:02:03');
  assert.equal(I.util.fmtTime(123), '2:03');
  assert.equal(I.util.fmtTime(-5), '0:00');
  assert.notEqual(I.util.uid(), I.util.uid());
});

test("bus : on/off/emit, un handler qui plante n'empêche pas les autres", () => {
  const I = H.fresh();
  const calls = [];
  const orig = console.error; console.error = () => {};
  const a = () => { throw new Error('x'); }, b = (d) => calls.push(d);
  I.bus.on('e', a); I.bus.on('e', b);
  I.bus.emit('e', 1);
  I.bus.off('e', a); I.bus.emit('e', 2);
  I.bus.off('e', b); I.bus.emit('e', 3);
  console.error = orig;
  assert.deepEqual(calls, [1, 2]);
});

test('catalog.idb sans indexedDB : résout sans planter', async () => {
  const I = H.fresh();
  assert.equal(await I.catalog.idb.open(), null);
  assert.equal(await I.catalog.idb.get('x'), undefined);
  assert.equal(await I.catalog.idb.set('x', 1), false);
  await I.catalog.load();
  assert.equal(I.catalog.live().length, 0);
});

// ---------------------------------------------------------------- 3. store
test('store : get/set/del/keys + repli mémoire', () => {
  const I = H.fresh();
  const s = I.store;
  assert.equal(s.get('a', 5), 5);
  s.set('a', { x: 1 });
  assert.deepEqual(s.get('a'), { x: 1 });
  assert.ok(localStorage.getItem('iptv.a'));
  s.del('a');
  assert.equal(s.get('a', 0), 0);
  const orig = localStorage.setItem;
  localStorage.setItem = () => { throw new Error('QuotaExceeded'); };
  const w = console.warn; console.warn = () => {};
  assert.equal(s.set('big', [1, 2]), false);
  console.warn = w;
  localStorage.setItem = orig;
  assert.deepEqual(s.get('big'), [1, 2]);
});

test('store.migrate idempotent', () => {
  const I = H.fresh();
  I.store.migrate();
  assert.equal(I.store.get('schema'), I.store.SCHEMA_VERSION);
  assert.deepEqual(I.store.get('profiles'), []);
  assert.deepEqual(I.store.get('sources'), []);
  assert.equal(I.store.get('settings').refreshHours, 24);
  I.store.set('profiles', [{ id: 'z' }]);
  const snap = JSON.stringify(Array.from(localStorage._m.entries()));
  I.store.migrate(); I.store.migrate();
  assert.equal(JSON.stringify(Array.from(localStorage._m.entries())), snap);
  assert.deepEqual(I.store.get('profiles'), [{ id: 'z' }]);
});

test('store.migrate : schéma plus récent que le code -> intact', () => {
  const I = H.fresh();
  I.store.set('schema', 99); I.store.set('profiles', [1]);
  const w = console.warn; console.warn = () => {};
  I.store.migrate();
  console.warn = w;
  assert.equal(I.store.get('schema'), 99);
  assert.deepEqual(I.store.get('profiles'), [1]);
});

test('store.exportAll / importAll aller-retour, cache exclu, JSON invalide refusé', () => {
  const I = H.fresh();
  const s = I.store; s.migrate();
  s.set('profiles', [{ id: 'p1', name: 'A' }]);
  s.set('p.p1.favs', ['f1']);
  s.set('cache.catalog', { big: true });
  s.set('backup.v0', 'old');
  const json = s.exportAll();
  const obj = JSON.parse(json);
  assert.equal(obj.app, 'iptv-tizen');
  assert.ok(!Object.keys(obj.data).some((k) => k.startsWith('cache.') || k.startsWith('backup.')), 'cache/backup exportés');
  assert.deepEqual(obj.data['p.p1.favs'], ['f1']);
  const I2 = H.fresh();
  assert.equal(I2.store.importAll(json), true);
  assert.deepEqual(I2.store.get('profiles'), [{ id: 'p1', name: 'A' }]);
  assert.deepEqual(I2.store.get('p.p1.favs'), ['f1']);
  assert.equal(I2.store.get('cache.catalog'), undefined);
  const I3 = H.fresh();
  for (const bad of ['pas du json', '{}', '{"app":"autre","data":{}}', '{"app":"iptv-tizen"}', 'null', '']) {
    assert.equal(I3.store.importAll(bad), false, 'devrait refuser : ' + bad);
  }
  assert.equal(I3.store.keys().length, 0, 'un import refusé ne doit rien écrire');
});

test("store : migration v1 -> v2 (goûts, rafraîchissement 24 h) conserve l'historique", () => {
  const I = H.fresh();
  // État d'une TV restée en schéma 1
  I.store.set('schema', 1);
  I.store.set('profiles', [{ id: 'b', name: 'Ben', avatar: 'fox', type: 'adult', pin: null, created: 1 }]);
  I.store.set('sources', [{ id: 's1', name: 'S', type: 'm3u', url: 'http://x' }]);
  I.store.set('settings', { hiddenCats: {}, catOrder: {}, kidCats: null, refreshHours: 6, aspect: 'auto' });
  I.store.set('p.b.watch', { 's1:movie:a': { pos: 100, dur: 7200, updated: 5, done: false } });
  I.store.set('p.b.favs', ['s1:movie:a']);
  const before = JSON.stringify(I.store.get('p.b.watch'));
  I.store.migrate();
  assert.equal(I.store.get('schema'), I.store.SCHEMA_VERSION);
  assert.equal(I.store.get('profiles')[0].club, '160', 'Ben : PSG par migration');
  assert.deepEqual(I.store.get('profiles')[0].likes, []);
  assert.equal(I.store.get('profiles')[0].name, 'Ben');
  assert.equal(I.store.get('settings').refreshHours, 24);
  assert.equal(JSON.stringify(I.store.get('p.b.watch')), before, 'historique conservé');
  assert.deepEqual(I.store.get('p.b.favs'), ['s1:movie:a']);
  assert.ok(I.store.get('backup.v1'), 'sauvegarde de la v1 créée');
  const snap = JSON.stringify(Array.from(localStorage._m.entries()));
  I.store.migrate();
  assert.equal(JSON.stringify(Array.from(localStorage._m.entries())), snap, 'idempotent');
  // Import d'une sauvegarde v1 : re-migrée
  const v1 = JSON.stringify({ app: 'iptv-tizen', schema: 1, at: 1, data: { profiles: [{ id: 'q', name: 'Q' }], 'p.q.watch': { x: { pos: 50 } } } });
  assert.equal(I.store.importAll(v1), true);
  assert.equal(I.store.get('schema'), I.store.SCHEMA_VERSION);
  assert.deepEqual(I.store.get('profiles').find((x) => x.id === 'q').likes, []);
  assert.equal(I.store.get('profiles').find((x) => x.id === 'q').club, undefined, 'autres profils : pas de club');
  assert.deepEqual(I.store.get('p.q.watch'), { x: { pos: 50 } });
});

test('artwork : nettoyage des titres IPTV pour la recherche TMDB', () => {
  const I = H.fresh();
  const c = I.artwork._clean;
  assert.deepEqual(c('FR | Le Dernier Convoi (2022) 4K'), { title: 'Le Dernier Convoi', year: 2022 });
  assert.deepEqual(c('[FR] Dune MULTI'), { title: 'Dune', year: undefined });
  assert.deepEqual(c('VF - Inception - 2010'), { title: 'Inception', year: 2010 });
  assert.equal(c('Les Aventures de Pixel').title, 'Les Aventures de Pixel');
  assert.equal(c('|FR| La Casa de Papel HD').title, 'La Casa de Papel');
});

test('xtream : identifiant YouTube de la bande-annonce', () => {
  const I = H.fresh();
  const y = I.xtream._ytId;
  assert.equal(y('dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(y('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=3'), 'dQw4w9WgXcQ');
  assert.equal(y('https://youtu.be/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(y(''), undefined);
  assert.equal(y('n/a'), undefined);
});

test('artwork.details : sans clé TMDB, résumé/bande-annonce M3U vides sans erreur', async () => {
  const I = H.fresh(); I.store.migrate();
  H.loadDemo();
  const film = I.catalog.items('movie')[0];
  const d = await I.artwork.details(film);
  assert.deepEqual(d, { plot: '', trailer: '' });
});

test('reco : les styles choisis orientent « Recommandé » sans historique', () => {
  const I = H.fresh(); I.store.migrate();
  const p = I.profiles.create({ name: 'G', likes: ['scifi'] });
  I.profiles.select(p.id);
  H.loadDemo();
  const cosmos = I.catalog.items('movie').find((m) => /Cosmos/.test(m.name));
  assert.ok(I.genres.match(cosmos).indexOf('scifi') >= 0, 'Cosmos Express reconnu science-fiction');
  const rec = I.reco.recommended(5).map((x) => x.name);
  assert.ok(/Cosmos|Robots/.test(rec[0]) && /Cosmos|Robots/.test(rec[1]), 'les 2 films de SF en tête : ' + rec.join(', '));
  // Un film très bien noté hors goûts ne passe pas devant
  I.catalog.items('movie').find((m) => /Mini Dragons/.test(m.name)).rating = 9.9;
  const rec2 = I.reco.recommended(5).map((x) => x.name);
  assert.ok(rec2.slice(0, 2).every((n) => /Cosmos|Robots/.test(n)), 'note élevée hors goûts reléguée : ' + rec2.join(', '));
  I.profiles.setLikes(p.id, ['action']);
  assert.deepEqual(I.profiles.likes(), ['action']);
  assert.ok(/Poursuite|Convoi/.test(I.reco.recommended(5)[0].name));
});

// ---------------------------------------------------------------- 4. profiles
test('profiles : create / update / remove', () => {
  const I = H.fresh(); I.store.migrate();
  const P = I.profiles;
  const a = P.create({ name: 'Alice', avatar: 'cat' });
  const k = P.create({ name: 'Kid', type: 'kid', pin: '1234' });
  assert.equal(P.list().length, 2);
  assert.equal(a.type, 'adult'); assert.equal(k.type, 'kid');
  assert.equal(P.create({ name: 'x'.repeat(50) }).name.length, 20);
  P.update(a.id, { name: 'Alicia', type: 'kid', bogus: 1 });
  assert.equal(P.get(a.id).name, 'Alicia');
  assert.equal(P.get(a.id).type, 'kid');
  assert.equal(P.get(a.id).bogus, undefined);
  P.select(a.id);
  P.toggleFav('x'); P.setData('watch', { a: 1 });
  I.store.set('p.' + k.id + '.favs', ['k']);
  assert.ok(I.store.keys().some((x) => x.startsWith('p.' + a.id + '.')));
  P.remove(a.id);
  assert.equal(P.get(a.id), null);
  assert.equal(P.current(), null);
  assert.ok(!I.store.keys().some((x) => x.startsWith('p.' + a.id + '.')), 'clés p.<id>.* effacées');
  assert.deepEqual(I.store.get('p.' + k.id + '.favs'), ['k'], 'autre profil intact');
  assert.equal(I.store.get('lastProfile'), undefined);
});

test("profiles.remove : ne supprime pas les clés d'un profil dont l'id est un préfixe", () => {
  const I = H.fresh();
  I.store.set('profiles', [{ id: 'ab' }, { id: 'abc' }]);
  I.store.set('p.ab.favs', [1]); I.store.set('p.abc.favs', [2]);
  I.profiles.remove('ab');
  assert.deepEqual(I.store.get('p.abc.favs'), [2]);
});

test('profiles : PIN profil et PIN parent', () => {
  const I = H.fresh();
  const P = I.profiles;
  const open = P.create({ name: 'Libre' });
  const lock = P.create({ name: 'Verrou', pin: '4321' });
  assert.equal(P.checkPin(open.id, ''), true);
  assert.equal(P.checkPin(lock.id, '4321'), true);
  assert.equal(P.checkPin(lock.id, 4321), true);
  assert.equal(P.checkPin(lock.id, '0000'), false);
  assert.equal(P.checkPin(lock.id, undefined), false);
  assert.equal(P.checkPin('inconnu', ''), false);
  assert.equal(P.parentPin.isSet(), false);
  assert.equal(P.parentPin.check('x'), true);
  P.parentPin.set(1234);
  assert.equal(P.parentPin.isSet(), true);
  assert.equal(P.parentPin.check('1234'), true);
  assert.equal(P.parentPin.check('9999'), false);
  P.update(lock.id, { pin: null });
  assert.equal(P.checkPin(lock.id, ''), true);
});

test('profiles : favoris isolés par profil', () => {
  const I = H.fresh();
  const P = I.profiles;
  const a = P.create({ name: 'A' }), b = P.create({ name: 'B' });
  assert.deepEqual(P.favs(), []);
  assert.equal(P.isFav('f1'), false);
  P.select(a.id);
  assert.equal(P.toggleFav('f1'), true);
  P.toggleFav('f2');
  assert.deepEqual(P.favs(), ['f2', 'f1']);
  P.select(b.id);
  assert.deepEqual(P.favs(), []);
  assert.equal(P.isFav('f1'), false);
  P.toggleFav('f1');
  assert.equal(P.toggleFav('f1'), false);
  assert.equal(P.isFav('f1'), false);
  P.select(a.id);
  assert.equal(P.isFav('f1'), true);
  assert.equal(I.store.get('lastProfile'), a.id);
});

// ---------------------------------------------------------------- 5. watch
function withProfile() {
  const I = H.fresh(); I.store.migrate();
  const p = I.profiles.create({ name: 'T' });
  I.profiles.select(p.id);
  return I;
}

test('watch : seuil « vu »', () => {
  const W = withProfile().watch;
  W.setProgress('a', 3000, 3200);
  assert.equal(W.status('a'), 'done');
  W.setProgress('b', 100, 7200);
  assert.equal(W.status('b'), 'progress');
  W.setProgress('c', 6600, 7200);
  assert.equal(W.status('c'), 'done');
  W.setProgress('d', 6900, 10000);
  assert.equal(W.status('d'), 'progress');
  W.setProgress('e', 9750, 10800);
  assert.equal(W.status('e'), 'done');
  W.setProgress('f', 7000, 7250);
  assert.equal(W.status('f'), 'done');
  W.setProgress('h', 4000, 5000);
  assert.equal(W.status('h'), 'progress');
  W.setProgress('i', 5, 7200);
  assert.equal(W.status('i'), 'none');
  assert.equal(W.status('inconnu'), 'none');
  assert.equal(W.isDone(10, 0), false);
});

test('watch : un contenu vu reste vu, resumePos', () => {
  const W = withProfile().watch;
  W.setProgress('a', 3000, 3200);
  W.setProgress('a', 50, 3200);
  assert.equal(W.status('a'), 'done');
  assert.equal(W.resumePos('a'), 0);
  W.setProgress('b', 20, 7200); assert.equal(W.resumePos('b'), 0);
  W.setProgress('b', 600, 7200); assert.equal(W.resumePos('b'), 600);
  assert.equal(W.resumePos('zzz'), 0);
});

test('watch : mark / markMany', () => {
  const I = withProfile(), W = I.watch;
  W.setProgress('m', 600, 7200, { kind: 'movie' });
  W.mark('m', true);
  assert.equal(W.status('m'), 'done'); assert.equal(W.get('m').pos, 7200);
  W.mark('m', false);
  assert.equal(W.status('m'), 'none');
  W.mark('x', true); W.mark('x', false);
  assert.equal(W.status('x'), 'none', 'entrée gardée non vue (la synchronisation propage le retrait)');
  assert.equal(W.get('x').done, false);
  const eps = [1, 2, 3].map((n) => ({ id: 'e' + n, seriesId: 'S', season: 1, episode: n, name: 'ep' + n }));
  W.markMany(eps, true);
  assert.equal(W.seriesStatus('S', ['e1', 'e2', 'e3']), 'done');
  W.markMany([eps[1]], false);
  assert.equal(W.seriesStatus('S', ['e1', 'e2', 'e3']), 'progress');
  assert.equal(W.get('e1').kind, 'episode');
});

test('watch : seriesStatus', () => {
  const W = withProfile().watch;
  const ids = ['e1', 'e2', 'e3'];
  assert.equal(W.seriesStatus('S', ids), 'none');
  W.setProgress('e1', 600, 2000, { kind: 'episode', seriesId: 'S' });
  assert.equal(W.seriesStatus('S', ids), 'progress');
  W.setProgress('e1', 1990, 2000, { seriesId: 'S' });
  W.setProgress('e2', 1990, 2000, { seriesId: 'S' });
  assert.equal(W.seriesStatus('S', ids), 'progress');
  W.setProgress('e3', 1990, 2000, { seriesId: 'S' });
  assert.equal(W.seriesStatus('S', ids), 'done');
  assert.equal(W.seriesStatus('S'), 'progress', 'sans liste ni état connu : au moins un vu');
  assert.equal(W.seriesStatus('Autre'), 'none');
});

test('watch : continueList (1 entrée par série, tri par date) et history', () => {
  const I = withProfile(), W = I.watch;
  const realNow = Date.now; let t = 1000;
  Date.now = () => (t += 1000);
  try {
    W.setProgress('m1', 600, 7200, { kind: 'movie' });
    W.setProgress('e1', 600, 2000, { kind: 'episode', seriesId: 'S' });
    W.setProgress('e2', 700, 2000, { kind: 'episode', seriesId: 'S' });
    W.setProgress('m2', 600, 7200, { kind: 'movie' });
    W.setProgress('e1', 650, 2000, { kind: 'episode', seriesId: 'S' });
    W.setProgress('done1', 7000, 7200, { kind: 'movie' });
    W.setProgress('ch', 5000, 0, { kind: 'live' });
    W.setProgress('tiny', 5, 7200, { kind: 'movie' });
  } finally { Date.now = realNow; }
  const ids = W.continueList().map((e) => e.itemId);
  assert.deepEqual(ids, ['e1', 'm2', 'm1']);
  assert.ok(!ids.includes('done1') && !ids.includes('ch') && !ids.includes('tiny'));
  const h = W.history().map((e) => e.itemId);
  assert.ok(h.includes('done1') && h.includes('m1') && !h.includes('tiny'));
  assert.deepEqual(Object.keys(W.watchedSeries()), ['S']);
});

test('watch : isolé par profil + lastChannel', () => {
  const I = withProfile();
  I.watch.setProgress('a', 600, 7200);
  I.watch.setLastChannel('c1');
  const other = I.profiles.create({ name: 'O' });
  I.profiles.select(other.id);
  assert.equal(I.watch.status('a'), 'none');
  assert.equal(I.watch.lastChannel(), null);
});

test('watch sans profil sélectionné : pas de plantage', () => {
  const I = H.fresh();
  I.watch.setProgress('a', 600, 7200);
  assert.equal(I.watch.status('a'), 'none');
  assert.deepEqual(I.watch.continueList(), []);
});

// ---------------------------------------------------------------- 6. newcontent
function setupSeries() {
  const I = withProfile();
  const r = H.loadDemo('demo.m3u', 's1');
  const pixel = r.series.find((s) => s.name === 'Les Aventures de Pixel');
  const planete = r.series.find((s) => s.name === 'Planète Bleue');
  return { I, r, pixel, planete };
}
function watchEp(I, series, ep) {
  I.watch.setProgress(ep.id, 600, 1500, { kind: 'episode', seriesId: series.id, season: ep.season, episode: ep.episode, name: ep.name });
  I.newcontent.onEpisodeStarted(series.id, ep.season, ep.id);
}

test("newcontent : saison 2 de Pixel -> alerte season ; Planète Bleue non regardée -> pas d'alerte", async () => {
  const { I, pixel, planete } = setupSeries();
  watchEp(I, pixel, pixel._episodes[0]);
  await H.tick();
  assert.ok(I.newcontent.knownEpisodes(pixel.id), 'référence créée au premier épisode lancé');
  assert.deepEqual(await I.newcontent.scan(), [], 'scan de référence : aucune alerte');
  assert.equal(I.newcontent.ribbon(pixel.id), null);
  H.loadDemo('demo_s2.m3u', 's1');
  const al = await I.newcontent.scan();
  assert.equal(al.length, 1);
  assert.equal(al[0].type, 'season');
  assert.equal(al[0].seriesId, pixel.id);
  assert.equal(al[0].season, 2);
  assert.equal(al[0].newIds.length, 2);
  assert.equal(al.some((a) => a.seriesId === planete.id), false);
  assert.equal(I.newcontent.ribbon(pixel.id), 'season');
  assert.equal(I.newcontent.ribbon(planete.id), null);
  assert.equal(I.newcontent.seasonRibbon(pixel.id, 2), 'season');
  assert.equal(I.newcontent.seasonRibbon(pixel.id, 1), null);
  assert.deepEqual(await I.newcontent.scan(), []);
  assert.equal(I.newcontent.alerts().length, 1);
});

test('newcontent : Planète Bleue regardée -> alerte episode (S01E03)', async () => {
  const { I, pixel, planete } = setupSeries();
  watchEp(I, pixel, pixel._episodes[0]);
  watchEp(I, planete, planete._episodes[0]);
  await H.tick();
  await I.newcontent.scan();
  H.loadDemo('demo_s2.m3u', 's1');
  const al = await I.newcontent.scan();
  assert.equal(al.length, 2);
  const pl = al.find((a) => a.seriesId === planete.id);
  assert.equal(pl.type, 'episode');
  assert.equal(pl.season, 1);
  assert.equal(pl.newIds.length, 1);
  assert.equal(I.newcontent.ribbon(planete.id), 'episode');
  assert.equal(I.newcontent.isNewEpisode(pl.episodeId), true);
});

test('newcontent : pending / markShown', async () => {
  const { I, pixel } = setupSeries();
  watchEp(I, pixel, pixel._episodes[0]);
  await H.tick(); await I.newcontent.scan();
  H.loadDemo('demo_s2.m3u', 's1');
  await I.newcontent.scan();
  const pend = I.newcontent.pending();
  assert.equal(pend.length, 1);
  I.newcontent.markShown(pend);
  assert.equal(I.newcontent.pending().length, 0);
  assert.equal(I.newcontent.alerts().length, 1, 'le ruban reste après affichage du pop-up');
  assert.equal(I.newcontent.ribbon(pixel.id), 'season');
});

test('newcontent : lancer S02E01 lève le ruban', async () => {
  const { I, pixel } = setupSeries();
  watchEp(I, pixel, pixel._episodes[0]);
  await H.tick(); await I.newcontent.scan();
  const r2 = H.loadDemo('demo_s2.m3u', 's1');
  await I.newcontent.scan();
  const pixel2 = r2.series.find((s) => s.id === pixel.id);
  const s2e1 = pixel2._episodes.find((e) => e.season === 2 && e.episode === 1);
  let fired = 0; I.bus.on('newcontent:changed', () => fired++);
  I.newcontent.onEpisodeStarted(pixel.id, 2, s2e1.id);
  assert.equal(I.newcontent.ribbon(pixel.id), null);
  assert.equal(I.newcontent.alerts().length, 0);
  assert.equal(fired, 1);
});

test('newcontent : seriesStatus repasse de done à progress avec une nouvelle saison (données demo)', async () => {
  const { I, pixel } = setupSeries();
  I.watch.markMany(pixel._episodes, true);
  I.newcontent.onEpisodeStarted(pixel.id, 1, pixel._episodes[0].id);
  await H.tick(); await I.newcontent.scan();
  assert.equal(I.watch.seriesStatus(pixel.id), 'done');
  H.loadDemo('demo_s2.m3u', 's1');
  await I.newcontent.scan();
  assert.equal(I.watch.seriesStatus(pixel.id), 'progress',
    'ids connus : ' + JSON.stringify(I.newcontent.knownEpisodes(pixel.id)));
});

test('newcontent : seriesStatus done -> progress avec URLs distinctes (logique pure)', async () => {
  const I = withProfile();
  const mk = (extra) => {
    let t = '#EXTM3U\n';
    [[1, 1], [1, 2]].concat(extra || []).forEach(([s, e]) => { t += '#EXTINF:-1 tvg-type="series" group-title="Series | X",Zed S0' + s + ' E0' + e + '\nhttp://x/zed' + s + e + '.mp4\n'; });
    return t;
  };
  const load = (t) => I.catalog._setData(H.toCatalogData(I.parsers.m3u(t, 's1')));
  load(mk());
  const sid = I.catalog.series()[0].id;
  const eps = I.catalog.series()[0]._episodes;
  I.watch.markMany(eps, true);
  I.newcontent.onEpisodeStarted(sid, 1, eps[0].id);
  await H.tick(); await I.newcontent.scan();
  assert.equal(I.watch.seriesStatus(sid), 'done');
  load(mk([[2, 1]]));
  const al = await I.newcontent.scan();
  assert.equal(al.length, 1); assert.equal(al[0].type, 'season');
  assert.equal(I.watch.seriesStatus(sid), 'progress');
});

test('newcontent : scan sans profil -> vide', async () => {
  const I = H.fresh();
  assert.deepEqual(await I.newcontent.scan(), []);
});

test('newcontent : saison non commencée après saison terminée -> ruban', () => {
  const I = withProfile(), W = I.watch, id = 'SX';
  I.profiles.setData('seriesState', { [id]: { seasons: [1, 2], counts: { 1: 2, 2: 2 }, ids: ['e1', 'e2', 'e3', 'e4'], checked: 0 } });
  const meta = { kind: 'episode', seriesId: id };
  assert.deepEqual(I.newcontent.unseenSeasons(id), [], 'rien vu');
  W.mark('e1', true, meta);
  assert.deepEqual(I.newcontent.unseenSeasons(id), [], 'saison 1 pas finie');
  assert.equal(I.newcontent.ribbon(id), null);
  W.mark('e2', true, meta);
  assert.deepEqual(I.newcontent.unseenSeasons(id), [2]);
  assert.equal(I.newcontent.seasonRibbon(id, 2), 'season');
  assert.equal(I.newcontent.seasonRibbon(id, 1), null);
  assert.equal(I.newcontent.ribbon(id), 'season');
  W.setProgress('e3', 100, 2000, meta);
  assert.deepEqual(I.newcontent.unseenSeasons(id), []);
  assert.equal(I.newcontent.seasonRibbon(id, 2), null);
  assert.equal(I.newcontent.ribbon(id), null);
});

// ---------------------------------------------------------------- 7. kids
test('kids.matches', () => {
  const I = H.fresh();
  const m = I.kids.matches;
  for (const ok of ['Dessins animés', 'Kids | Junior', 'Films Enfants', 'Jeunesse', 'Films | Animation', 'Disney Junior', 'Séries | Jeunesse'])
    assert.equal(m(ok), true, ok);
  for (const no of ['Hotel Sports', 'Adult Kids XXX', 'Sport', 'Info', 'Documentaires', 'Films | Action', 'Horreur Jeunesse', 'Hot Kids', 'Kids 18+', ''])
    assert.equal(m(no), false, no);
});

test('kids : allowedList auto / setAllowed / resetAuto', () => {
  const I = withProfile();
  H.loadDemo('demo.m3u', 's1');
  const auto = I.kids.allowedList();
  const allCats = ['live', 'movie', 'series'].flatMap((k) => I.catalog.allCategories(k));
  const nm = (id) => allCats.find((c) => c.id === id).name;
  assert.deepEqual(auto.map(nm).sort(), ['Films | Animation', 'Films Enfants', 'Jeunesse', 'Séries | Animation'].sort());
  const one = I.catalog.allCategories('movie')[0].id;
  I.kids.setAllowed([one]);
  assert.deepEqual(I.kids.allowedList(), [one]);
  assert.equal(I.kids.allowed(one), true);
  I.kids.setAllowed([]);
  assert.deepEqual(I.kids.allowedList(), []);
  assert.equal(I.kids.allowed(one), false);
  I.kids.resetAuto();
  assert.deepEqual(I.kids.allowedList().sort(), auto.slice().sort());
});

test('kids : filtrage catalog.categories/items/search pour un profil Enfant', () => {
  const I = H.fresh(); I.store.migrate();
  const adult = I.profiles.create({ name: 'Papa' });
  const kid = I.profiles.create({ name: 'Zoe', type: 'kid' });
  H.loadDemo('demo.m3u', 's1');
  I.profiles.select(adult.id);
  assert.equal(I.kids.active(), false);
  assert.equal(I.catalog.categories('movie').length, 4);
  assert.equal(I.catalog.items('movie').length, 8);
  assert.equal(I.catalog.items('live').length, 6);
  I.profiles.select(kid.id);
  assert.equal(I.kids.active(), true);
  assert.deepEqual(I.catalog.categories('movie').map((c) => c.name).sort(), ['Films | Animation', 'Films Enfants'].sort());
  assert.deepEqual(I.catalog.categories('live').map((c) => c.name).sort(), ['Jeunesse']);
  assert.deepEqual(I.catalog.categories('series').map((c) => c.name), ['Séries | Animation']);
  assert.deepEqual(names(I.catalog.items('movie')).sort(), ['Le Lapin Géant (2008)', 'Les Petits Nuages (2014)', 'Mini Dragons (2016)', "Mon Ami l'Ours (2018)"]);
  assert.deepEqual(names(I.catalog.items('live')), ['Démo Jeunesse', 'Démo Jeunesse 2']);
  assert.deepEqual(names(I.catalog.items('series')), ['Les Aventures de Pixel']);
  const s = I.catalog.search('demo');
  assert.deepEqual(names(s.live), ['Démo Jeunesse', 'Démo Jeunesse 2']);
  assert.equal(I.catalog.search('convoi').movies.length, 0);
  assert.equal(I.catalog.search('lapin').movies.length, 1);
  assert.equal(I.catalog.search('planete').series.length, 0);
  assert.equal(I.catalog.search('pixel').series.length, 1);
  assert.equal(I.catalog.visible(I.catalog.series().find((x) => x.name === 'Les Aventures de Pixel')), true);
  assert.equal(I.catalog.visible(I.catalog.series().find((x) => x.name === 'Planète Bleue')), false);
  I.profiles.select(adult.id);
  assert.equal(I.catalog.items('movie').length, 8);
});

test('catalog : catégories masquées, ordre personnalisé', () => {
  const I = withProfile();
  H.loadDemo('demo.m3u', 's1');
  const cats = I.catalog.categories('live');
  assert.equal(cats.length, 4);
  I.store.set('settings', { hiddenCats: { live: [cats[0].id] }, catOrder: { live: [cats[3].id] } });
  const c2 = I.catalog.categories('live');
  assert.equal(c2.length, 3);
  assert.ok(!c2.some((c) => c.id === cats[0].id));
  assert.equal(c2[0].id, cats[3].id);
  assert.equal(I.catalog.items('live').length, 6 - I.catalog.live().filter((c) => c.categoryId === cats[0].id).length);
  assert.deepEqual(I.catalog.live().map((c) => c.num), [1, 2, 3, 4, 5, 6]);
});

// ---------------------------------------------------------------- 8. reco
function synth(spec) {
  const movie = [], categories = [], cats = {};
  spec.forEach((s, i) => {
    const cid = 'x:movie:' + (s.cat || s.genre);
    if (!cats[cid]) { cats[cid] = 1; categories.push({ id: cid, kind: 'movie', name: s.cat || s.genre, sourceId: 'x' }); }
    movie.push({ id: 'x:movie:' + i, kind: 'movie', sourceId: 'x', name: s.genre + i, categoryId: cid,
      genres: [s.genre], rating: s.rating, year: s.year, added: Date.now() - i * 1000 });
  });
  return { live: [], movie, series: [], categories, epgUrls: [], loadedAt: Date.now() };
}
const mainOf = (I, it) => I.util.norm(it.genres[0]);
function maxRun(I, list) {
  let best = 0, run = 0, last = null;
  list.forEach((it) => { const g = mainOf(I, it); run = g === last ? run + 1 : 1; last = g; best = Math.max(best, run); });
  return best;
}

test("reco : sans historique -> fallback (mieux notés d'abord)", () => {
  const I = withProfile();
  const spec = [];
  for (let i = 0; i < 6; i++) spec.push({ genre: 'A' + i, rating: 5 + i });
  for (let i = 0; i < 4; i++) spec.push({ genre: 'B' + i });
  I.catalog._setData(synth(spec));
  const r = I.reco.recommended(8);
  assert.equal(r.length, 8);
  assert.equal(r[0].rating, 10);
  assert.ok(r.slice(0, 6).every((x) => x.rating));
  assert.equal(I.reco.becauseYouWatched(3).length, 0);
  H.loadDemo('demo.m3u', 's1');
  assert.equal(I.reco.recommended(20).length, 10);
});

test("reco : après des films d'animation -> majoritairement animation, rien de déjà vu", () => {
  const I = withProfile();
  const spec = [];
  for (let i = 0; i < 10; i++) spec.push({ genre: 'Animation', cat: 'Films | Animation', rating: 6 });
  for (let i = 0; i < 4; i++) spec.push({ genre: 'Action', rating: 6 });
  for (let i = 0; i < 4; i++) spec.push({ genre: 'Drame', rating: 6 });
  for (let i = 0; i < 4; i++) spec.push({ genre: 'Western', rating: 6 });
  I.catalog._setData(synth(spec));
  const movies = I.catalog.movies();
  I.watch.setProgress(movies[0].id, 7000, 7200, { kind: 'movie' });
  I.watch.setProgress(movies[1].id, 7000, 7200, { kind: 'movie' });
  I.watch.setProgress(movies[2].id, 600, 7200, { kind: 'movie' });
  const r = I.reco.recommended(8);
  assert.equal(r.length, 8);
  const seen = new Set([movies[0].id, movies[1].id, movies[2].id]);
  assert.ok(r.every((x) => !seen.has(x.id)), 'contenu déjà vu recommandé');
  const anim = r.filter((x) => mainOf(I, x) === 'animation').length;
  assert.ok(anim >= 4, 'animation : ' + anim + '/8');
  assert.equal(new Set(r.map((x) => x.id)).size, r.length, 'doublons');
});

test('reco : « Mes goûts » change « Recommandé » même avec un historique chargé', () => {
  const I = withProfile();
  const spec = [];
  for (let i = 0; i < 10; i++) spec.push({ genre: 'Drame', rating: 6 });
  for (let i = 0; i < 6; i++) spec.push({ genre: 'Comédie', rating: 6 });
  I.catalog._setData(synth(spec));
  const movies = I.catalog.movies();
  for (let i = 0; i < 4; i++) I.watch.setProgress(movies[i].id, 7000, 7200, { kind: 'movie' });
  const comedies = (r) => r.filter((x) => mainOf(I, x) === 'comedie').length;
  const before = comedies(I.reco.recommended(6).slice(0, 6));
  I.profiles.setLikes(I.profiles.currentId(), ['comedie']);
  const after = I.reco.recommended(6);
  assert.ok(comedies(after) >= 3 && comedies(after) > before, 'comédies avant ' + before + ', après ' + comedies(after) + '/6');
});

test("reco : règle de diversité (jamais 4 du même genre d'affilée)", () => {
  const I = withProfile();
  const spec = [];
  for (let i = 0; i < 20; i++) spec.push({ genre: 'Animation', rating: 8 });
  for (let i = 0; i < 6; i++) spec.push({ genre: 'Action', rating: 5 });
  for (let i = 0; i < 4; i++) spec.push({ genre: 'Drame', rating: 5 });
  I.catalog._setData(synth(spec));
  const movies = I.catalog.movies();
  I.watch.setProgress(movies[0].id, 7000, 7200, { kind: 'movie' });
  I.watch.setProgress(movies[1].id, 7000, 7200, { kind: 'movie' });
  for (const n of [8, 12, 20]) {
    const r = I.reco.recommended(n);
    assert.ok(maxRun(I, r) <= 3, 'n=' + n + ' plus longue suite : ' + maxRun(I, r) + ' [' + r.map((x) => x.genres[0][0]).join('') + ']');
  }
  const d = I.reco._diversify(I.catalog.movies(), 12);
  assert.ok(maxRun(I, d) <= 3);
});

test('reco : diversité quand il reste trop peu d\'autres genres (n grand)', () => {
  const I = withProfile();
  const spec = [];
  for (let i = 0; i < 12; i++) spec.push({ genre: 'Animation', rating: 8 });
  for (let i = 0; i < 3; i++) spec.push({ genre: 'Action', rating: 5 });
  I.catalog._setData(synth(spec));
  const movies = I.catalog.movies();
  I.watch.setProgress(movies[0].id, 7000, 7200, { kind: 'movie' });
  const r = I.reco.recommended(14);
  assert.ok(maxRun(I, r) <= 3, 'plus longue suite : ' + maxRun(I, r) + ' [' + r.map((x) => x.genres[0][0]).join('') + ']');
});

test('reco : becauseYouWatched renvoie des rangées avec items', () => {
  const I = withProfile();
  const spec = [];
  for (let i = 0; i < 8; i++) spec.push({ genre: 'Animation', cat: 'Films | Animation', rating: 7 });
  for (let i = 0; i < 6; i++) spec.push({ genre: 'Action', rating: 7 });
  I.catalog._setData(synth(spec));
  const m = I.catalog.movies();
  I.watch.setProgress(m[0].id, 7000, 7200, { kind: 'movie' });
  const rows = I.reco.becauseYouWatched(3);
  assert.ok(rows.length >= 1);
  rows.forEach((row) => {
    assert.ok(row.title && row.items.length >= 3);
    assert.ok(row.items.every((x) => x.id !== m[0].id));
  });
  assert.ok(rows[0].items.every((x) => mainOf(I, x) === 'animation'));
  const used = rows.flatMap((r) => r.items.map((x) => x.id));
  assert.equal(new Set(used).size, used.length, 'même titre dans 2 rangées');
});

test('reco : avec la démo (Pixel regardé) -> Pixel exclu, goût animation', () => {
  const I = withProfile();
  const r = H.loadDemo('demo.m3u', 's1');
  const pixel = r.series.find((s) => s.name === 'Les Aventures de Pixel');
  I.watch.setProgress(pixel._episodes[0].id, 600, 1500, { kind: 'episode', seriesId: pixel.id });
  I.profiles.toggleFav(r.movies[0].id);
  const rec = I.reco.recommended(20);
  assert.ok(!rec.some((x) => x.id === pixel.id), 'série commencée recommandée');
  assert.ok(rec.length > 0);
  assert.ok(I.reco._taste()['g:animation'] > 0);
  assert.equal(I.reco.recentlyAdded(3).length, 3);
});

test('reco : filtrage Enfant respecté', () => {
  const I = H.fresh(); I.store.migrate();
  const kid = I.profiles.create({ name: 'Zoe', type: 'kid' });
  const r = H.loadDemo('demo.m3u', 's1');
  I.profiles.select(kid.id);
  const allowed = new Set(I.catalog.items('movie').concat(I.catalog.items('series')).map((x) => x.id));
  assert.ok(allowed.size > 0 && allowed.size < 10);
  const lapin = r.movies.find((m) => m.name.startsWith('Le Lapin'));
  I.watch.setProgress(lapin.id, 7000, 7200, { kind: 'movie' });
  for (const x of I.reco.recommended(20)) assert.ok(allowed.has(x.id), 'non autorisé : ' + x.name);
  for (const row of I.reco.becauseYouWatched(3)) row.items.forEach((x) => assert.ok(allowed.has(x.id)));
  for (const x of I.reco.recentlyAdded(20)) assert.ok(allowed.has(x.id), 'recentlyAdded non filtré : ' + x.name);
  const kid2 = I.profiles.create({ name: 'Leo', type: 'kid' });
  I.profiles.select(kid2.id);
  for (const x of I.reco.recommended(20)) assert.ok(allowed.has(x.id), 'fallback non autorisé : ' + x.name);
});

// ---------------------------------------------------------------- 9. regroupement des qualités
test('channels._parse : qualité, codec, clé de regroupement', () => {
  const I = H.fresh();
  const p = I.channels._parse;
  assert.equal(p('FR| TF1 HD').quality, 'HD');
  assert.equal(p('FR| TF1 HD').key, p('FR| TF1 FHD').key);
  const h = p('FR: TF1 4K HEVC');
  assert.equal(h.codec, 'HEVC');
  assert.equal(h.quality, '4K');
  assert.equal(h.key, p('FR| TF1 HD').key);
  assert.equal(p('TF1 ᴴᴰ').quality, 'HD');
  assert.equal(p('TF1 ғʜᴅ').quality, 'FHD');
  // Pays et préfixes ignorés : une même chaîne FR/BE, « |FR| |4K| », « TF1 [FR] » est regroupée
  assert.equal(p('FR| TF1 HD').key, p('BE| TF1 HD').key);
  assert.equal(p('|FR| |4K| TF1').key, p('FR| TF1 HD').key);
  assert.equal(p('|FR| |4K| TF1').quality, '4K');
  assert.equal(p('TF1 [FR] FHD').key, p('FR TF1 HD').key);
  assert.equal(p('TNT| France 2 HD').display, 'France 2');
  assert.equal(p('UK| BBC One HD').display, 'BBC One');
  assert.notEqual(p('FR| TF1 +1 HD').key, p('FR| TF1 HD').key);
  assert.notEqual(p('FR| Canal+ FHD').key, p('FR| Canal FHD').key);
  const m6 = p('FR| M6 H.265 1080p');
  assert.equal(m6.codec, 'HEVC');
  assert.equal(m6.quality, 'FHD');
  assert.equal(m6.base, 'M6');
});

function liveSetup() {
  const I = H.fresh();
  const A = 'x:live:A', B = 'x:live:B';
  const mk = (id, name, cat, num) => ({ id: 'x:live:' + id, kind: 'live', sourceId: 'x', name, categoryId: cat, num, url: 'http://u/' + id });
  const live = [mk('1', 'FR| TF1 HD', A, 1), mk('2', 'FR| TF1 4K', B, 50), mk('3', 'FR| TF1 SD', A, 70),
    mk('4', 'FR| M6 HD', A, 2), mk('5', 'FR| Arte', A, 3)];
  I.catalog._setData({ live, movie: [], series: [],
    categories: [{ id: A, kind: 'live', name: 'A', sourceId: 'x' }, { id: B, kind: 'live', name: 'B', sourceId: 'x' }],
    epgUrls: [], loadedAt: Date.now() });
  return { I, A, B };
}
const setS = (I, o) => I.store.set('settings', Object.assign({}, I.store.get('settings', {}), o));

test('catalogue : chaînes regroupées par qualité', () => {
  const { I, A, B } = liveSetup();
  const live = I.catalog.live();
  assert.equal(live.length, 3);
  const g = live.find((c) => c.variants);
  assert.ok(g);
  assert.deepEqual(g.variants.map((v) => v.name.split(' ').pop()), ['4K', 'HD', 'SD']);
  assert.deepEqual(g.categoryIds.slice().sort(), [A, B].sort());
  assert.ok(I.catalog.items('live', B).some((c) => c.id === g.id));
  assert.equal(I.catalog.byId('x:live:1').id, g.id);
  assert.equal(I.catalog.liveRaw().length, 5);
});

test('channels.pick / choose', () => {
  const { I } = liveSetup();
  const g = I.catalog.live().find((c) => c.variants);
  assert.equal(I.channels.pick(g).name, 'FR| TF1 4K');
  setS(I, { liveQuality: 'FHD' });
  assert.equal(I.channels.pick(g).name, 'FR| TF1 HD');
  setS(I, { liveQuality: 'SD' });
  assert.equal(I.channels.pick(g).name, 'FR| TF1 SD');
  setS(I, { liveQuality: 'best' });
  I.channels.choose(g, 'SD');
  assert.equal(I.channels.pick(g).name, 'FR| TF1 SD');
  I.channels.choose(g, null);
  assert.equal(I.channels.pick(g).name, 'FR| TF1 4K');
});

test('groupQualities désactivé : liste non regroupée', () => {
  const { I } = liveSetup();
  setS(I, { groupQualities: false });
  I.catalog.regroup();
  assert.equal(I.catalog.live().length, 5);
});

test('groupQualities désactivé : un id de groupe mémorisé désigne encore une version', () => {
  const { I } = liveSetup();
  const gid = I.catalog.live().find((c) => c.variants).id;
  setS(I, { groupQualities: false });
  I.catalog.regroup();
  const it = I.catalog.byId(gid);
  assert.ok(it && !it.variants && /TF1/.test(it.name), 'favori / dernière chaîne « g:… » toujours résolu');
});

test('favoris : version et groupe = même chaîne (affichage, retrait)', () => {
  const { I } = liveSetup();
  const p = I.profiles.create({ name: 'A' }); I.profiles.select(p.id);
  const g = I.catalog.live().find((c) => c.variants);
  I.profiles.toggleFav('x:live:1'); // favori mémorisé avant le regroupement (id de version)
  assert.equal(I.profiles.isFav(g.id), true);
  assert.equal(I.profiles.toggleFav(g.id), false, 'retrait depuis le groupe');
  assert.deepEqual(I.profiles.favs(), []);
});

test('newcontent : marquer la nouvelle saison vue lève le ruban', async () => {
  const { I, pixel } = setupSeries();
  watchEp(I, pixel, pixel._episodes[0]);
  await H.tick(); await I.newcontent.scan();
  const r2 = H.loadDemo('demo_s2.m3u', 's1');
  await I.newcontent.scan();
  assert.equal(I.newcontent.alerts().length, 1);
  const s2 = r2.series.find((s) => s.id === pixel.id)._episodes.filter((e) => e.season === 2);
  I.watch.markMany(s2, true);
  assert.equal(I.newcontent.alerts().length, 0);
});

// ---------------------------------------------------------------- synchronisation entre TV
test('sync.candidates : recherche du relais près de la dernière adresse, sans doublon ni soi-même', () => {
  const S = H.fresh().sync;
  const c = S.candidates(['192.168.86', '192.168.86', '', '192.168.1'], '192.168.86.59', '192.168.86.21');
  assert.deepStrictEqual(c.slice(0, 3), ['192.168.86.59', '192.168.86.58', '192.168.86.60']);
  assert.strictEqual(c.length, 254 * 2 - 1);
  assert.ok(!c.includes('192.168.86.21'));
  assert.strictEqual(c[253], '192.168.1.1');
});

test('sync.mergeDocs : suivi le plus récent, favoris modifiés en dernier, profils supprimés', () => {
  const I = H.fresh(), S = I.sync;
  const a = { deleted: {}, profiles: {
    p1: { meta: { id: 'p1', name: 'Ben', created: 1 }, watch: { m: { pos: 100, updated: 10 }, n: { pos: 5, updated: 50 } }, favs: ['x'], favsAt: 20 },
    p2: { meta: { id: 'p2', name: 'Old', created: 1 }, watch: {}, favs: [], favsAt: 0 } } };
  const b = { deleted: { p2: 99 }, profiles: {
    p1: { meta: { id: 'p1', name: 'Benjamin', created: 1, updated: 30 }, watch: { m: { pos: 900, updated: 40 }, n: { pos: 1, updated: 2 } }, favs: ['x', 'y'], favsAt: 30 },
    p3: { meta: { id: 'p3', name: 'Kid', created: 5 }, watch: {}, favs: [], favsAt: 0 } } };
  const m = S.mergeDocs(a, b);
  assert.deepEqual(Object.keys(m.profiles).sort(), ['p1', 'p3']);
  assert.equal(m.profiles.p1.meta.name, 'Benjamin');
  assert.equal(m.profiles.p1.watch.m.pos, 900);
  assert.equal(m.profiles.p1.watch.n.pos, 5);
  assert.deepEqual(m.profiles.p1.favs, ['x', 'y']);
  assert.equal(m.deleted.p2, 99);
  assert.deepEqual(S.mergeDocs(m, a), S.mergeDocs(a, m), 'ordre indifférent');
});

test('sync : localDoc / applyDoc entre deux TV (sans PIN ni identifiants)', () => {
  // TV 1
  let I = H.fresh(); I.store.migrate();
  const p = I.profiles.create({ name: 'Ben', pin: '1234' });
  I.profiles.select(p.id);
  I.watch.setProgress('film', 1200, 7200, { kind: 'movie' });
  I.profiles.toggleFav('chaine');
  I.store.set('sources', [{ id: 's', url: 'http://secret', user: 'u', pass: 'p' }]);
  const doc1 = JSON.parse(JSON.stringify(I.sync.localDoc()));
  assert.ok(!JSON.stringify(doc1).includes('secret') && !JSON.stringify(doc1).includes('1234'));
  // TV 2 : vide
  I = H.fresh(); I.store.migrate();
  const ch = I.sync.applyDoc(I.sync.mergeDocs({}, doc1));
  assert.ok(ch.profiles && ch.watch && ch.favs);
  assert.equal(I.profiles.list().length, 1);
  I.profiles.select(p.id);
  assert.equal(I.watch.resumePos('film'), 1200);
  assert.ok(I.profiles.isFav('chaine'));
  // Suppression propagée
  I.profiles.remove(p.id);
  const doc2 = I.sync.localDoc();
  const back = I.sync.mergeDocs(doc1, doc2);
  assert.deepEqual(Object.keys(back.profiles), []);
});

test('playlists : une seule active, bascule, nouvelle données à plusieurs actives', () => {
  const I = H.fresh(); I.store.migrate();
  const C = I.catalog;
  C.saveSources([{ id: 'a', name: 'A', enabled: true }, { id: 'b', name: 'B', enabled: true }, { id: 'c', name: 'C', enabled: false }]);
  assert.equal(C.activeId(), 'a', 'anciennes données : la première active gagne');
  C.setActive('c');
  assert.deepEqual(C.sources().map((s) => s.enabled), [false, false, true]);
  assert.equal(C.active().name, 'C');
  C.setActive('zzz'); // supprimée entre-temps : repli sur la première
  assert.equal(C.activeId(), 'a');
  C.saveSources([{ id: 'x', name: 'X', enabled: false }]);
  assert.equal(C.activeId(), 'x', 'aucune active : la première');
});

test('clé de contenu : même œuvre dans deux playlists', () => {
  const I = H.fresh();
  const k = I.catalog.titleKey;
  assert.equal(k('FR - Le Lapin (2008) VOSTFR 4K'), k('Le Lapin'));
  assert.equal(k('|FR| Le Lapin [FHD] 2008'), k('le lapin'));
  assert.notEqual(k('Le Lapin'), k('Le Lapin 2'));
});

test('suivi lié entre playlists : vu, reprise, « Reprendre », séries', () => {
  const I = withProfile(), C = I.catalog, W = I.watch;
  // Playlist A
  let r = H.loadDemo('demo.m3u', 'A');
  const film = r.movies.find((m) => m.name.startsWith('Le Lapin'));
  W.setProgress(film.id, 1200, 7200, { kind: 'movie', name: film.name });
  const pixel = r.series.find((s) => s.name === 'Les Aventures de Pixel');
  const ep2 = pixel._episodes.find((e) => e.episode === 2);
  W.setProgress(ep2.id, 600, 1500, { kind: 'episode', seriesId: pixel.id, season: 1, episode: 2, name: ep2.name });
  const ep1 = pixel._episodes.find((e) => e.episode === 1);
  W.mark(ep1.id, true, { kind: 'episode', seriesId: pixel.id, season: 1, episode: 1, name: ep1.name });
  // Bascule sur la playlist B (mêmes œuvres, autres ids)
  r = H.loadDemo('demo_s2.m3u', 'B');
  const filmB = r.movies.find((m) => m.name.startsWith('Le Lapin'));
  const pixelB = r.series.find((s) => s.name === 'Les Aventures de Pixel');
  assert.notEqual(filmB.id, film.id);
  assert.equal(W.resumePos(filmB.id), 1200, 'reprise du film');
  const ep1B = pixelB._episodes.find((e) => e.season === 1 && e.episode === 1);
  const ep2B = pixelB._episodes.find((e) => e.season === 1 && e.episode === 2);
  assert.equal(W.status(ep1B.id), 'done', 'épisode vu');
  assert.equal(W.resumePos(ep2B.id), 600, 'reprise épisode');
  const cont = W.continueList();
  assert.ok(cont.some((e) => e.itemId === filmB.id), '« Reprendre » : film de la playlist B');
  assert.ok(cont.some((e) => e.seriesId === pixelB.id), '« Reprendre » : série de la playlist B');
  assert.ok(W.watchedSeries()[pixelB.id]);
  // Retrait du « vu » dans B : l'emporte (plus récent)
  W.mark(ep1B.id, false);
  assert.equal(W.status(ep1B.id), 'none');
});

test('favoris liés entre playlists (films, chaînes)', () => {
  const I = withProfile(), P = I.profiles;
  let r = H.loadDemo('demo.m3u', 'A');
  // (démo : deux films partagent une URL, donc un id → on prend un film sans doublon)
  const film = r.movies.find((m) => I.catalog.byId(m.id) === m);
  const chan = I.catalog.live()[0];
  P.toggleFav(film.id); P.toggleFav(chan.id);
  r = H.loadDemo('demo_s2.m3u', 'B');
  const filmB = r.movies.find((m) => I.catalog.byId(m.id) === m && I.catalog.titleKey(m.name) === I.catalog.titleKey(film.name));
  const chanB = I.catalog.live().find((c) => I.catalog.contentKey(c) === I.catalog.contentKey(chan) || c.name === chan.name);
  assert.ok(P.isFav(filmB.id), 'film favori dans la playlist B');
  const shown = P.favItem(film.id);
  assert.ok(shown && shown.sourceId === 'B' && I.catalog.contentKey(shown) === I.catalog.contentKey(filmB), 'favori A affiché comme élément B');
  if (chanB) assert.ok(P.isFav(chanB.id), 'chaîne favorite dans la playlist B');
  P.toggleFav(filmB.id); // retrait depuis B : retire aussi le favori de A
  assert.ok(!P.isFav(filmB.id));
  assert.ok(!P.favs().includes(film.id));
});

test('langue des recommandations : titres EN écartés', () => {
  const I = withProfile(), G = I.genres;
  I.catalog._setData({ live: [], series: [], epgUrls: [], loadedAt: Date.now(),
    categories: [{ id: 'cfr', kind: 'movie', name: 'FR | Action' }, { id: 'cen', kind: 'movie', name: 'EN | Action' }, { id: 'cx', kind: 'movie', name: 'Action' }],
    movie: [
      { id: 'a', kind: 'movie', name: 'Film A', categoryId: 'cfr', rating: 8 },
      { id: 'b', kind: 'movie', name: 'Film B', categoryId: 'cen', rating: 9 },
      { id: 'c', kind: 'movie', name: 'EN - Film C', categoryId: 'cx', rating: 9 },
      { id: 'd', kind: 'movie', name: 'Film D', categoryId: 'cx', rating: 7 },
      { id: 'e', kind: 'movie', name: 'Film E VOSTFR', categoryId: 'cx', rating: 7 },
      { id: 'f', kind: 'movie', name: 'Les Enfants du marais', categoryId: 'cx', rating: 6 }] });
  assert.equal(G.lang(I.catalog.byId('a')), 'fr');
  assert.equal(G.lang(I.catalog.byId('b')), 'other');
  assert.equal(G.lang(I.catalog.byId('c')), 'other');
  assert.equal(G.lang(I.catalog.byId('d')), '');
  assert.equal(G.lang(I.catalog.byId('f')), '');
  const ids = I.reco.recommended(10).map((x) => x.id).sort();
  assert.deepEqual(ids, ['a', 'd', 'f']);
  const s = I.store.get('settings'); s.recoLang = 'all'; I.store.set('settings', s);
  assert.equal(I.reco.recommended(10).length, 6);
});

test('langue : pas de faux positif sur les mots français', () => {
  const I = withProfile(), G = I.genres;
  I.catalog._setData({ live: [], series: [], epgUrls: [], loadedAt: Date.now(),
    categories: [{ id: 'k', kind: 'movie', name: 'Films de Noël' }, { id: 'u', kind: 'movie', name: 'Netflix US' }, { id: 'v', kind: 'movie', name: 'English Movies' }],
    movie: [
      { id: '1', kind: 'movie', name: 'Robots en Fusion (2027)', categoryId: 'k' },
      { id: '2', kind: 'movie', name: 'Us (2019)', categoryId: 'k' },
      { id: '3', kind: 'movie', name: 'Film', categoryId: 'u' },
      { id: '4', kind: 'movie', name: 'Film', categoryId: 'v' },
      { id: '5', kind: 'movie', name: '[EN] Film', categoryId: 'k' },
      { id: '6', kind: 'movie', name: '|FR| Film', categoryId: 'v' }] });
  const L = (id) => G.lang(I.catalog.byId(id));
  assert.deepEqual(['1', '2', '3', '4', '5', '6'].map(L), ['', '', 'other', 'other', 'other', 'fr']);
});

test('« Reprendre » : épisode suivant d\'une série en cours, film non fini', () => {
  const I = withProfile(), W = I.watch;
  const r = H.loadDemo('demo.m3u', 's1');
  const pixel = r.series.find((s) => s.name === 'Les Aventures de Pixel');
  const eps = pixel._episodes.slice().sort((a, b) => a.episode - b.episode);
  const meta = (e) => ({ kind: 'episode', seriesId: pixel.id, season: e.season, episode: e.episode, name: e.name });
  W.mark(eps[0].id, true, meta(eps[0]));
  let up = W.upNext();
  assert.equal(up.length, 1);
  assert.equal(up[0].itemId, eps[1].id, 'épisode 2 proposé');
  W.setProgress(eps[1].id, 300, 1500, meta(eps[1]));
  assert.equal(W.upNext().length, 0, 'épisode en cours : déjà dans continueList');
  assert.ok(W.continueList().some((e) => e.itemId === eps[1].id));
  W.mark(eps[1].id, true, meta(eps[1])); W.mark(eps[2].id, true, meta(eps[2]));
  assert.equal(W.upNext().length, 0, 'série entièrement vue : rien');
});

test('licence : essai de 7 jours, code appareil, clés lic.* hors sauvegarde', () => {
  const IPTV = H.fresh();
  const L = IPTV.license;
  assert.equal(L.required(), false); // TV de la maison : jamais bloquée
  const now = Date.now();
  assert.equal(L.trialLeft(now), 7);
  assert.equal(L.trialLeft(now + 6.5 * 86400000), 1);
  assert.equal(L.trialLeft(now + 7 * 86400000), 0);
  assert.match(L.code(), /^[A-Z2-9]{8}$/);
  assert.equal(L.code(), L.code());
  IPTV.store.set('lic.paid', true);
  const dump = JSON.parse(IPTV.store.exportAll()).data;
  assert.equal(Object.keys(dump).some((k) => k.indexOf('lic.') === 0), false);
  // Import d'une sauvegarde contenant une licence : ignorée
  IPTV.store.del('lic.paid');
  IPTV.store.importAll(JSON.stringify({ app: 'iptv-tizen', schema: 2, data: { 'lic.paid': true } }));
  assert.equal(L.paid(), false);
});

test('licence : verify retire la licence seulement sur un « non » explicite du serveur', async () => {
  const IPTV = H.fresh();
  const L = IPTV.license;
  const answer = (r) => { IPTV.util.fetchJSON = () => (r instanceof Error ? Promise.reject(r) : Promise.resolve(r)); };
  IPTV.store.set('lic.paid', true);
  answer(new Error('hors ligne'));
  await assert.rejects(L.verify());
  assert.equal(L.paid(), true);
  answer({ error: 'Stripe 500' });
  assert.equal(await L.verify(), true);
  answer({ paid: true });
  assert.equal(await L.verify(), true);
  answer({ paid: false }); // licence reprise par un autre appareil (récupération par e-mail)
  assert.equal(await L.verify(), false);
});

test('trending : top 10 = tendances TMDB présentes dans la playlist, dans leur ordre', () => {
  const I = H.fresh(); I.store.migrate();
  const m = (id, name, year) => ({ id, kind: 'movie', name, year, categoryId: 'c' });
  const items = [m('a', 'FR | Dune : Deuxième partie (2024) 4K'), m('b', 'Oppenheimer', 2023), m('c', 'Lucky Luke (1984)'),
    m('d', 'Wicked'), m('e', 'Oppenheimer (1990)')];
  const list = [
    { title: 'Wicked', original: 'Wicked', year: 2024 },
    { title: 'Lucky Luke', original: 'Lucky Luke', year: 2026 }, // autre année : pas le même film
    { title: 'Inconnu', original: 'Unknown', year: 2025 },
    { title: 'Oppenheimer', original: 'Oppenheimer', year: 2023 },
    { title: 'Dune : Deuxième partie', original: 'Dune: Part Two', year: 2024 }
  ];
  assert.deepEqual(I.trending.match(list, items).map((x) => x.id), ['d', 'b', 'a']);
  assert.deepEqual(I.trending.top('movie'), []); // rien en mémoire (pas de clé TMDB) : rangée masquée
});

test('catalog.copies : même titre, autre année = pas une copie', () => {
  const I = H.fresh();
  const s = (id, name, year) => ({ id, kind: 'series', name, year, categoryId: 'c' });
  const a = s('a', 'FR - Lucky Luke (1984)'), b = s('b', 'MULTI - Lucky Luke (1984)'), c = s('c', 'Lucky Luke (2026)'), d = s('d', 'Lucky Luke');
  I.catalog._setData({ live: [], movie: [], series: [a, b, c, d], categories: [], epgUrls: [], loadedAt: Date.now() });
  assert.deepEqual(I.catalog.copies(a).map((x) => x.id), ['b', 'd']);
  assert.deepEqual(I.catalog.copies(c).map((x) => x.id), ['d']);
  const e = s('e', 'Lucky Luke', 1984);
  I.catalog._setData({ live: [], movie: [], series: [e, c], categories: [], epgUrls: [], loadedAt: Date.now() });
  assert.deepEqual(I.catalog.copies(e), []);
});

test('sync : catégories masquées / ordre / Enfant partagés entre TV (ids de playlist différents)', () => {
  // TV 1 : playlist « s1 », 2 catégories masquées
  let I = H.fresh(); I.store.migrate();
  I.store.set('sources', [{ id: 's1', type: 'xtream', server: 'http://user:pw@prov.example:8080/', user: 'u', pass: 'p' }]);
  const set1 = I.store.get('settings');
  set1.hiddenCats = { movie: ['s1:movie:c7', 's1:movie:c9'] }; set1.catOrder = { live: ['s1:live:c2'] }; set1.kidCats = ['s1:movie:c3'];
  I.store.set('settings', set1);
  const doc1 = JSON.parse(JSON.stringify(I.sync.localDoc()));
  const txt = JSON.stringify(doc1);
  assert.ok(!txt.includes('prov.example') && !txt.includes('pw') && !txt.includes('s1:'), 'ni serveur, ni identifiants, ni id local');
  // TV 2 : même fournisseur enregistré sous l'id « zz », rien de masqué
  I = H.fresh(); I.store.migrate();
  I.store.set('sources', [{ id: 'zz', type: 'xtream', server: 'http://prov.example:8080', user: 'u', pass: 'p' }]);
  const doc2 = I.sync.localDoc();
  const ch = I.sync.applyDoc(I.sync.mergeDocs(doc2, doc1));
  assert.ok(ch.cats);
  const s2 = I.store.get('settings');
  assert.deepEqual(s2.hiddenCats.movie, ['zz:movie:c7', 'zz:movie:c9']);
  assert.deepEqual(s2.catOrder.live, ['zz:live:c2']);
  assert.deepEqual(s2.kidCats, ['zz:movie:c3']);
  // Pas de nouvelle date après l'application : la TV 2 ne réécrase pas avec une copie
  assert.equal(I.sync.localDoc().cats.at, doc1.cats.at);
  // Modification sur la TV 2 : elle passe devant
  s2.hiddenCats.movie = []; I.store.set('settings', s2);
  const doc3 = I.sync.localDoc();
  assert.ok(doc3.cats.at > doc1.cats.at);
  assert.deepEqual(I.sync.mergeDocs(doc1, doc3).cats.hidden.movie, []);
});

test('sync.mergeDocs : favoris fusionnés (une liste plus récente sans chaînes ne les efface pas), retraits respectés', () => {
  const S = H.fresh().sync;
  const mk = (favs, favsAt, favsDel) => ({ deleted: {}, profiles: { p1: { meta: { id: 'p1', name: 'B', created: 1 }, watch: {}, favs, favsAt, favsDel } } });
  const tv = mk(['live1', 'film1', 'live2'], 10, {}), cast = mk(['film1', 'film2'], 50, {});
  const m = S.mergeDocs(tv, cast).profiles.p1;
  assert.deepEqual(m.favs.slice().sort(), ['film1', 'film2', 'live1', 'live2']);
  // retrait volontaire de live2 sur la TV (plus récent que l'ajout) : reste retiré
  const tv2 = mk(['live1', 'film1'], 60, { live2: 60 });
  const m2 = S.mergeDocs(S.mergeDocs(tv, cast), tv2).profiles.p1;
  assert.deepEqual(m2.favs.slice().sort(), ['film1', 'film2', 'live1']);
  assert.deepEqual(S.mergeDocs(tv, cast).profiles.p1.favs.slice().sort(), S.mergeDocs(cast, tv).profiles.p1.favs.slice().sort());
});

// ---------------------------------------------------------------- Mode Noël
test('xmas : activation automatique en décembre, réglage par profil, compte à rebours', () => {
  const I = H.fresh();
  const X = I.xmas, d = (m, j, h, mi) => new Date(2026, m, j, h || 0, mi || 0);
  assert.equal(X.isActive(d(10, 30, 23, 59), 'auto'), false); // 30 novembre
  assert.equal(X.isActive(d(11, 1), 'auto'), true);          // 1er décembre 00:00
  assert.equal(X.isActive(d(11, 24), 'auto'), true);
  assert.equal(X.isActive(d(11, 31, 23, 59), 'auto'), true);
  assert.equal(X.isActive(new Date(2027, 0, 1, 0, 0), 'auto'), false);
  assert.equal(X.isActive(new Date(2027, 11, 1), 'auto'), true); // revient chaque année
  assert.equal(X.isActive(d(5, 1), 'on'), true);
  assert.equal(X.isActive(d(11, 24), 'off'), false);
  assert.deepEqual(X.countdown(d(11, 1)), { key: 'xmas.count', n: 24 });
  assert.deepEqual(X.countdown(d(11, 23)), { key: 'xmas.count', n: 2 });
  assert.deepEqual(X.countdown(d(11, 24)), { key: 'xmas.merry' });
  assert.deepEqual(X.countdown(d(11, 25)), { key: 'xmas.merry' });
  assert.deepEqual(X.countdown(d(11, 26)), { key: 'xmas.holidays' });
  assert.deepEqual(X.countdown(d(11, 31, 23, 59)), { key: 'xmas.holidays' });
  assert.deepEqual(X.countdown(d(10, 30)), { key: 'xmas.count', n: 25 });
  assert.equal(X.mode(), 'auto');
  assert.equal(X.anim(), 'full');
});
