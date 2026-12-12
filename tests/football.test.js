'use strict';
// Club favori : migration, heures de Bruxelles, phases, calendrier ESPN (simulé), chaîne (EPG puis table), profils sans club / Enfant
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('./harness');

const MIN = 60000, HOUR = 3600000;
const iso = (ms) => new Date(ms).toISOString().slice(0, 16) + 'Z';

function espnEvent(id, t, home, away, o) {
  o = o || {};
  const tm = (n) => ({ id: String(n[0]), displayName: n[1], shortDisplayName: n[2] || n[1] });
  return {
    id: String(id), date: iso(t), league: { slug: o.lg || 'fra.1', name: o.lgName || 'French Ligue 1' },
    competitions: [{
      venue: { fullName: 'Parc des Princes' },
      status: { type: { state: o.state || 'pre', name: o.sn || 'STATUS_SCHEDULED', shortDetail: o.clock || '' } },
      competitors: [
        { homeAway: 'home', team: tm(home), score: o.hs === undefined ? undefined : { displayValue: String(o.hs) } },
        { homeAway: 'away', team: tm(away), score: o.as === undefined ? undefined : { displayValue: String(o.as) } }
      ]
    }]
  };
}
const PSG = [160, 'Paris Saint-Germain', 'PSG'], LYON = [167, 'Lyon', 'Lyon'], PFC = [6851, 'Paris FC', 'Paris FC'], LENS = [175, 'Lens', 'Lens'];

async function setup(profileName, club) {
  const I = H.fresh();
  I.util.fetchJSON = () => Promise.resolve({ events: [] }); // l'arrivée sur le profil lance déjà un rafraîchissement
  const p = I.profiles.create({ name: profileName || 'Ben', club: club === undefined ? '160' : club });
  I.profiles.select(p.id);
  await H.tick(); await H.tick();
  return { I, p };
}
function serve(I, fixtures, results) {
  I.util.fetchJSON = (url) => (/fixture=true/.test(url) ? Promise.resolve({ events: fixtures }) : results ? Promise.resolve({ events: results }) : Promise.reject(new Error('offline')));
}

test('football : migration v3 — PSG pour Ben et Liham seulement, autres goûts intacts', () => {
  const I = H.fresh();
  I.store.set('schema', 2);
  I.store.set('profiles', [
    { id: 'a', name: 'Ben', likes: ['scifi'], type: 'adult' }, { id: 'b', name: ' liham ', likes: [], type: 'kid' },
    { id: 'c', name: 'Maman', likes: ['drama'], type: 'adult' }, { id: 'd', name: 'Ben', club: '174' }]);
  I.store.migrate();
  const ps = I.store.get('profiles');
  assert.equal(ps[0].club, '160'); assert.equal(ps[1].club, '160');
  assert.equal(ps[2].club, undefined); assert.equal(ps[3].club, '174', 'un club déjà choisi n\'est pas écrasé');
  assert.deepEqual(ps[0].likes, ['scifi']); assert.deepEqual(ps[2].likes, ['drama']);
  assert.equal(I.store.get('schema'), 4);
  assert.equal(ps[0].nation, '478'); assert.equal(ps[1].nation, '478'); assert.equal(ps[2].nation, undefined);
});

test('football : heure de Bruxelles, « Aujourd\'hui / Demain / Sam. 20 déc. », heure d\'hiver et d\'été', async () => {
  const { I } = await setup();
  const F = I.football;
  const now = Date.UTC(2026, 11, 12, 10, 0);                 // sam. 12/12 11:00 à Bruxelles (UTC+1)
  assert.equal(F.when(Date.UTC(2026, 11, 12, 20, 0), now), 'Aujourd\'hui 21:00');
  assert.equal(F.when(Date.UTC(2026, 11, 13, 17, 0), now), 'Demain 18:00');
  assert.equal(F.when(Date.UTC(2026, 11, 20, 20, 0), now), 'Dim. 20 déc. 21:00');
  assert.equal(F.when(Date.UTC(2026, 11, 12, 23, 30), now), 'Demain 00:30', 'minuit passé à Bruxelles = demain');
  // été (UTC+2) et bascule du 28 mars 2027 : 20:00 UTC le 27 mars = 21:00, le 29 mars = 22:00
  assert.equal(F.clock(Date.UTC(2026, 6, 14, 19, 0)), '21:00');
  assert.equal(F.clock(Date.UTC(2027, 2, 27, 20, 0)), '21:00');
  assert.equal(F.clock(Date.UTC(2027, 2, 29, 20, 0)), '22:00');
  assert.equal(F.clock(Date.UTC(2027, 9, 31, 20, 0)), '21:00'); // après le 31 oct. 2027 (bascule hiver) : UTC+1
});

test('football : calendrier ESPN — 3 prochains matchs, demain / dans 20 min / en cours / terminé / reporté / annulé', async () => {
  const { I, p } = await setup();
  const F = I.football, now = Date.now();
  serve(I, [
    espnEvent(1, now + 20 * MIN, PSG, LYON),
    espnEvent(2, now + 26 * HOUR, LENS, PSG, { lg: 'uefa.champions', lgName: 'UEFA Champions League' }),
    espnEvent(3, now + 5 * 86400000, PSG, PFC),
    espnEvent(4, now + 9 * 86400000, PSG, LENS),
    espnEvent(5, now + 12 * 86400000, PSG, LYON, { state: 'post', sn: 'STATUS_POSTPONED' }),
    espnEvent(6, now + 13 * 86400000, [999, 'TBD Away'], PSG)
  ]);
  assert.equal(await F.refresh('160'), true);
  const up = F.upcoming('160', 3);
  assert.deepEqual(up.map((m) => m.id), ['1', '2', '3']);
  assert.equal(F.phase(up[0]), 'pre');
  assert.ok(F.matches('160').every((m) => !/TBD/.test(m.home.name + m.away.name)), 'adversaire inconnu écarté');
  assert.equal(F.competition(up[1]), 'Ligue des champions');
  assert.equal(F.phase(F.matches('160').find((m) => m.id === '5')), 'pp', 'reporté');
  // en cours
  serve(I, [espnEvent(7, now - 30 * MIN, PSG, LYON, { state: 'in', sn: 'STATUS_FIRST_HALF', hs: 1, as: 0, clock: '30\'' })]);
  await F.refresh('160');
  const live = F.matches('160')[0];
  assert.equal(F.phase(live), 'in'); assert.equal(live.hs, 1);
  assert.equal(F.todayMatch('160').id, '7');
  // terminé depuis peu : carte encore là ; 2 h 30 après le coup d'envoi : disparue
  assert.equal(F.todayMatch('160', live.t + 140 * MIN) ? F.phase(live, live.t + 140 * MIN) : 'none', 'in', 'état « en cours » conservé tant que l\'API ne dit pas fini');
  serve(I, [], [espnEvent(7, now - 100 * MIN, PSG, LYON, { state: 'post', sn: 'STATUS_FULL_TIME', hs: 2, as: 1 })]);
  await F.refresh('160');
  const done = F.matches('160').find((m) => m.id === '7');
  assert.equal(F.phase(done), 'post');
  assert.equal(F.todayMatch('160', done.t + 100 * MIN).id, '7');
  assert.equal(F.todayMatch('160', done.t + 151 * MIN), null, 'carte retirée 2 h 30 après');
  // annulé : ni rangée ni carte
  serve(I, [espnEvent(8, now + 3 * HOUR, PSG, LYON, { state: 'post', sn: 'STATUS_CANCELED' })]);
  await F.refresh('160');
  assert.ok(!F.upcoming('160', 3).some((m) => m.id === '8'), 'match annulé : pas dans la rangée');
  assert.ok(!F.todayMatch('160') || F.todayMatch('160').id !== '8', 'match annulé : pas de carte');
  assert.equal(p.club, '160');
});

test('football : API hors ligne — dernières données du cache, nouvel essai plus tard ; aucun match à venir', async () => {
  const { I } = await setup();
  const F = I.football, now = Date.now();
  serve(I, [espnEvent(1, now + 2 * 86400000, PSG, LYON)]);
  await F.refresh('160');
  I.util.fetchJSON = () => Promise.reject(new Error('Réseau'));
  assert.equal(await F.refresh('160'), false);
  assert.equal(F.upcoming('160', 3).length, 1, 'le cache reste affiché');
  assert.equal(F.offline('160'), true);
  serve(I, []);
  await F.refresh('160');
  assert.equal(F.upcoming('160', 3).length, 0);
  assert.equal(F.homeRow(), null, 'rien à montrer : pas de rangée');
});

test('football : changement d\'horaire détecté', async () => {
  const { I } = await setup();
  const F = I.football, now = Date.now();
  serve(I, [espnEvent(1, now + 2 * 86400000, PSG, LYON)]);
  await F.refresh('160');
  serve(I, [espnEvent(1, now + 2 * 86400000 + 3 * HOUR, PSG, LYON)]);
  assert.equal(await F.refresh('160'), true);
  assert.equal(F.matches('160')[0].t, Math.floor((now + 2 * 86400000 + 3 * HOUR) / MIN) * MIN);
});

test('football : profil sans club = ni rangée ni carte ; rangée et carte avec club', async () => {
  const a = await setup('Maman', null);
  assert.equal(a.I.football.homeRow(), null); assert.equal(a.I.football.dayCards().length, 0); assert.equal(a.I.football.enabled(), false);
  const { I } = await setup('Ben');
  const now = Date.now();
  serve(I, [espnEvent(1, now + 2 * HOUR, PSG, LYON), espnEvent(2, now + 3 * 86400000, PSG, LENS)]);
  await I.football.refresh('160');
  const row = I.football.homeRow();
  assert.equal(row.title, 'Paris Saint-Germain — Prochains matchs'); assert.equal(row.items.length, 2);
  assert.equal(I.football.dayCards()[0].kind, 'matchcard');
});

function mkChannels(I, names, epg) {
  const live = names.map((n, i) => ({ id: 's1:live:' + i, kind: 'live', name: n, sourceId: 's1', categoryId: 'c' + (i % 2), epgId: 'e' + i, num: i + 1, url: 'http://x/' + i }));
  I.catalog._setData({ live, movie: [], series: [], categories: [{ id: 'c0', kind: 'live', name: 'Sport' }, { id: 'c1', kind: 'live', name: 'Cinéma' }], epgUrls: [], loadedAt: Date.now() });
  const progs = {}; Object.keys(epg || {}).forEach((i) => { progs['e' + i] = epg[i]; });
  I.epg._set(progs);
  return live;
}

test('football : chaîne trouvée dans l\'EPG (deux équipes, bon créneau), pas une rediffusion ni un autre créneau', async () => {
  const { I } = await setup();
  const F = I.football, t0 = Date.UTC(2026, 11, 12, 20, 0);
  const m = { id: '1', t: t0, lg: 'fra.1', home: { id: '160', name: 'Paris Saint-Germain', short: 'PSG' }, away: { id: '167', name: 'Lyon', short: 'Lyon' } };
  mkChannels(I, ['FR| Canal+ Foot FHD', 'Ligue 1+ 2 HD', 'Ligue 1+ 3 HD', 'TF1'], {
    0: [{ start: t0 - HOUR, stop: t0 + 2 * HOUR, title: 'Documentaire', desc: 'Nature' }],
    1: [{ start: t0 - 5 * MIN, stop: t0 + 2 * HOUR, title: 'Ligue 1 : PSG - Lyon', desc: 'en direct du Parc des Princes' }],
    2: [{ start: t0 - 5 * MIN, stop: t0 + 2 * HOUR, title: 'Ligue 1 : Lens - Brest', desc: '' }],
    3: [{ start: t0 - 2 * HOUR, stop: t0 - 5 * MIN, title: 'PSG - Lyon (rediffusion)', desc: '' }]
  });
  const r = F.resolve('160', [m])['1'];
  assert.equal(r.how, 'epg'); assert.equal(r.channel.name, 'Ligue 1+ 2 HD');
  // « PSG » + « match » seulement
  I.epg._set({ e0: [{ start: t0, stop: t0 + 2 * HOUR, title: 'Le match du PSG', desc: '' }] });
  assert.equal(F.resolve('160', [m])['1'].channel.name, 'FR| Canal+ Foot FHD');
  // match absent de l'EPG et table ambiguë (deux chaînes Ligue 1+) : aucune chaîne, diffuseur connu
  I.epg._set({});
  const r2 = F.resolve('160', [m])['1'];
  assert.equal(r2.channel, null); assert.equal(r2.label, 'Ligue 1+');
});

test('football : table compétition → diffuseur seulement si une seule chaîne correspond ; chaîne introuvable = aucune', async () => {
  const { I } = await setup();
  const F = I.football, t0 = Date.UTC(2026, 11, 12, 20, 0);
  const m = { id: '2', t: t0, lg: 'uefa.champions', home: { id: '160', name: 'Paris Saint-Germain', short: 'PSG' }, away: { id: '175', name: 'Lens', short: 'Lens' } };
  mkChannels(I, ['BE| Canal+ Sport 360 4K', 'Canal+ Series', 'TF1']);
  const r = F.resolve('160', [m])['2'];
  assert.equal(r.how, 'table'); assert.equal(r.channel.name, 'BE| Canal+ Sport 360 4K', 'Canal+ Séries n\'est pas un diffuseur de foot');
  mkChannels(I, ['Canal+ Foot', 'Canal+ Sport']);
  assert.equal(F.resolve('160', [m])['2'].channel, null, 'deux candidates = pas de choix au hasard');
  assert.equal(F.resolve('160', [m])['2'].cands.length, 2, 'les deux candidates sont proposées au choix');
  mkChannels(I, ['TF1', 'M6']);
  const r3 = F.resolve('160', [m])['2'];
  assert.equal(r3.channel, null); assert.equal(r3.label, 'Canal+');
  const m2 = Object.assign({}, m, { lg: 'xxx.1' });
  assert.equal(F.resolve('160', [m2])['2'].label, '', 'compétition inconnue : pas de diffuseur');
});

test('football : profil Enfant — la chaîne vient de la playlist entière, seule cette chaîne est proposée', async () => {
  const { I } = await setup('Liham');
  const kid = I.profiles.create({ name: 'Liham', type: 'kid', club: '160' });
  I.profiles.select(kid.id);
  const F = I.football, t0 = Date.UTC(2026, 11, 12, 20, 0);
  const live = mkChannels(I, ['Sport FR', 'Disney Junior'], { 0: [{ start: t0, stop: t0 + 2 * HOUR, title: 'PSG - Lyon', desc: '' }] });
  I.kids.setAllowed(['c1']);            // seule la catégorie « Cinéma » est permise à l'enfant
  assert.equal(I.catalog.items('live').length, 1, 'le filtre Enfant masque la chaîne de sport ailleurs');
  const m = { id: '1', t: t0, lg: 'fra.1', home: { id: '160', name: 'Paris Saint-Germain', short: 'PSG' }, away: { id: '167', name: 'Lyon', short: 'Lyon' } };
  const r = F.resolve('160', [m])['1'];
  assert.equal(r.channel.id, live[0].id);
  assert.equal(I.catalog.items('live').length, 1, 'rien d\'autre n\'est débloqué');
});

test('football : chaîne retenue par compétition, et programme déjà en cours au coup d\'envoi', async () => {
  const { I } = await setup();
  const F = I.football, t0 = Date.UTC(2026, 11, 19, 20, 0);
  const m = { id: '9', t: t0, lg: 'fra.coupe_de_france', home: { id: '160', name: 'Paris Saint-Germain', short: 'PSG' }, away: { id: '1', name: 'Saint-Pierre Milizac', short: 'Milizac' } };
  const live = mkChannels(I, ['beIN SPORTS 1 FHD', 'beIN SPORTS 2 FHD']);
  const r = F.resolve('160', [m])['9'];
  assert.equal(r.channel, null); assert.equal(r.cands.length, 2);
  F.rememberChannel(m, live[1].id);
  const r2 = F.resolve('160', [m])['9'];
  assert.equal(r2.how, 'pref'); assert.equal(r2.channel.id, live[1].id);
  // le guide reste prioritaire : programme commencé 40 min avant, mentionnant les deux équipes
  I.epg._set({ e0: [{ start: t0 - 40 * MIN, stop: t0 + 3 * HOUR, title: 'Coupe de France', desc: 'Milizac - PSG' }] });
  const r3 = F.resolve('160', [m])['9'];
  assert.equal(r3.how, 'epg'); assert.equal(r3.channel.id, live[0].id);
});

test('football : équipe nationale (France) — seconde rangée, alias français, pas de faux positif sur « France 2 en direct »', async () => {
  const I = H.fresh();
  I.util.fetchJSON = () => Promise.resolve({ events: [] });
  const p = I.profiles.create({ name: 'Ben', club: '160', nation: '478' });
  I.profiles.select(p.id);
  await H.tick(); await H.tick();
  const F = I.football, now = Date.now();
  assert.equal(F.club('478').name, 'France'); assert.equal(F.club('164').name, 'Espagne');
  assert.deepEqual(F.teams().map((x) => x.kind), ['club', 'nation']);
  I.util.fetchJSON = (url) => Promise.resolve({ events: /\/478\//.test(url) && /fixture=true/.test(url)
    ? [espnEvent(50, now + 4 * 86400000, [478, 'France', 'France'], [164, 'Spain', 'Spain'], { lg: 'uefa.nations', lgName: 'UEFA Nations League' })]
    : /fixture=true/.test(url) ? [espnEvent(51, now + 2 * 86400000, PSG, LYON)] : [] });
  await F.refresh('160'); await F.refresh('478');
  assert.equal(F.homeRow('nation').items.length, 1, 'match dans 4 jours : affiché');
  const row = F.homeRow('nation');
  assert.equal(row.title, 'France — Prochains matchs'); assert.equal(row.key, 'nation');
  assert.equal(F.competition(row.items[0]._m), 'Ligue des nations');
  assert.equal(F.homeRow('club').key, 'club');
  const t0 = Date.UTC(2027, 2, 25, 19, 45);
  const m = { id: '50', t: t0, lg: 'uefa.nations', home: { id: '478', name: 'France', short: 'France' }, away: { id: '164', name: 'Spain', short: 'Spain' } };
  mkChannels(I, ['TF1 HD', 'France 2', 'M6'], {
    1: [{ start: t0 - 30 * MIN, stop: t0 + 2 * HOUR, title: 'Le journal de France 2 en direct', desc: '' }],
    0: [{ start: t0 - 10 * MIN, stop: t0 + 2 * HOUR, title: 'Football : France - Espagne', desc: 'Ligue des nations' }]
  });
  const r = F.resolve('478', [m])['50'];
  assert.equal(r.how, 'epg'); assert.equal(r.channel.name, 'TF1 HD');
});

test('football : équipe nationale — seulement les matchs des 30 prochains jours', async () => {
  const I = H.fresh();
  I.util.fetchJSON = (url) => Promise.resolve({ events: /fixture=true/.test(url) ? [
    espnEvent(1, Date.now() + 10 * 86400000, [478, 'France', 'France'], [164, 'Spain', 'Spain'], { lg: 'uefa.nations' }),
    espnEvent(2, Date.now() + 45 * 86400000, [478, 'France', 'France'], [459, 'Belgium', 'Belgium'], { lg: 'uefa.nations' })] : [] });
  const p = I.profiles.create({ name: 'X', nation: '478', club: '160' });
  I.profiles.select(p.id);
  await H.tick(); await H.tick();
  const ids = I.football.homeRow('nation').items.map((x) => x._m.id);
  assert.deepEqual(ids, ['1']);
  I.util.fetchJSON = () => Promise.resolve({ events: [espnEvent(3, Date.now() + 45 * 86400000, [478, 'France', 'France'], [459, 'Belgium', 'Belgium'], { lg: 'uefa.nations' })] });
  await I.football.refresh('478');
  assert.equal(I.football.homeRow('nation'), null, 'rien dans les 30 jours : pas de rangée');
  assert.equal(I.football.upcoming('160', 3).length >= 0, true);
});
