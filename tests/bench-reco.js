// Mesure du coût du calcul des rangées de l'accueil (reco) sur un gros catalogue : node tests/bench-reco.js
const H = require('./harness');
const I = H.fresh(); I.store.migrate();
const p = I.profiles.create({ name: 'T', likes: ['sf', 'action', 'thriller'] });
I.profiles.select(p.id);
const G = ['Action', 'Animation', 'Drame', 'Comédie', 'Science-Fiction', 'Thriller', 'Horreur', 'Western', 'Romance', 'Documentaire'];
const movie = [], series = [], categories = [];
for (let c = 0; c < 40; c++) categories.push({ id: 'x:movie:c' + c, kind: 'movie', name: 'FR | Films ' + G[c % 10], sourceId: 'x' });
for (let c = 0; c < 20; c++) categories.push({ id: 'x:series:c' + c, kind: 'series', name: 'FR | Séries ' + G[c % 10], sourceId: 'x' });
for (let i = 0; i < 25000; i++) movie.push({ id: 'x:movie:' + i, kind: 'movie', sourceId: 'x', name: 'Film ' + i, categoryId: 'x:movie:c' + (i % 40),
  genres: [G[i % 10], G[(i * 7) % 10]], cast: ['Acteur ' + (i % 300), 'Actrice ' + (i % 211)], director: 'Réal ' + (i % 90),
  rating: (i % 90) / 10, year: 1970 + (i % 55), added: Date.now() - i * 60000 });
for (let i = 0; i < 6000; i++) series.push({ id: 'x:series:' + i, kind: 'series', sourceId: 'x', name: 'Série ' + i, categoryId: 'x:series:c' + (i % 20),
  genres: [G[i % 10]], rating: (i % 80) / 10, year: 1990 + (i % 35), added: Date.now() - i * 90000 });
I.catalog._setData({ live: [], movie, series, categories, epgUrls: [], loadedAt: Date.now() });
for (let i = 0; i < 15; i++) I.watch.setProgress(movie[i * 37].id, 7000, 7200, { kind: 'movie' });
for (let i = 0; i < 6; i++) I.profiles.toggleFav ? I.profiles.toggleFav(movie[i * 101].id) : null;
function run(label) {
  const t0 = performance.now();
  I.reco.recommended(20); I.reco.becauseYouWatched(3); I.reco.recentlyAdded(30);
  console.log(label, Math.round(performance.now() - t0) + ' ms');
}
run('1er calcul'); run('2e calcul'); run('3e calcul');
