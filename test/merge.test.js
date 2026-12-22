import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inWindow, linkNews, mergeGames } from '../src/merge.js';
import { normalizeGenres } from '../src/lib/genres.js';
import { countdown, matchesInterests, newsMatches, score } from '../site/match.js';

const game = (title, source, extra = {}) => ({
  title, date: '2027-03-05', datePrecision: 'day', platforms: ['PC'], genres: [], screenshots: [],
  ratings: {}, links: [{ label: source, url: `https://example.org/${source}` }], sources: [source], popularity: 10, ...extra,
});

test('dasselbe Spiel aus zwei Quellen erscheint einmal', () => {
  const merged = mergeGames([
    game('Star Quest™', 'Steam', { image: 'https://example.org/i.jpg', datePrecision: 'month', date: '2027-03-31' }),
    game('Star Quest', 'Wikipedia', { platforms: ['PS5'], genres: ['Action'], image: null }),
  ]);
  assert.equal(merged.length, 1);
  assert.deepEqual(merged[0].platforms.sort(), ['PC', 'PS5']);
  assert.equal(merged[0].date, '2027-03-05');
  assert.equal(merged[0].image, 'https://example.org/i.jpg');
  assert.deepEqual(merged[0].genres, ['Action']);
  assert.equal(merged[0].links.length, 2);
});

test('Neuauflage Jahre später bleibt ein eigener Eintrag', () => {
  const merged = mergeGames([game('Doom Land', 'Steam'), game('Doom Land', 'Nintendo', { date: '2020-01-01' })]);
  assert.equal(merged.length, 2);
  assert.notEqual(merged[0].id, merged[1].id);
});

test('Genres aus verschiedenen Quellen werden vereinheitlicht', () => {
  assert.deepEqual(normalizeGenres(['Simulationen', 'Simulation', 'Early Access', 'Adventure', 'Rougelike']), ['Simulation', 'Abenteuer', 'Roguelike']);
});

test('Zeitfenster', () => {
  const now = new Date('2026-12-22');
  assert.equal(inWindow({ date: '2026-11-01' }, now), true);
  assert.equal(inWindow({ date: '2026-01-01' }, now), false);
  assert.equal(inWindow({ date: null }, now), true);
});

test('Meldungen hängen am genauesten Titel', () => {
  const games = [{ id: 'a', title: 'Call of Duty' }, { id: 'b', title: 'Call of Duty: Modern Warfare 4' }, { id: 'c', title: 'Control' }];
  const [first, second] = linkNews(games, [{ title: 'Call of Duty: Modern Warfare 4 – Season 1' }, { title: 'Take control of your life' }]);
  assert.deepEqual(first.games, ['b']);
  assert.deepEqual(second.games, []);
});

test('Kürzel und römische Zahlen', () => {
  const [item] = linkNews([{ id: 'g', title: 'Grand Theft Auto VI' }], [{ title: 'GTA 6: Neues zum Start' }]);
  assert.deepEqual(item.games, ['g']);
});

test('Interessen', () => {
  const profile = { keywords: ['Halo'], platforms: [], genres: [], starred: [] };
  const halo = { id: 'h', title: 'Halo: Neu', platforms: ['Xbox Series'], genres: ['Shooter'] };
  assert.equal(matchesInterests(halo, profile), true);
  assert.equal(matchesInterests({ ...halo, title: 'Halloween' }, profile), false);
  assert.equal(matchesInterests(halo, { ...profile, platforms: ['PS5'] }), false);
  assert.equal(matchesInterests(halo, { ...profile, keywords: [], platforms: ['Xbox Series'] }), true);
  assert.equal(matchesInterests(halo, { ...profile, keywords: [] }), false);
  assert.equal(matchesInterests(halo, { ...profile, keywords: [], platforms: ['PS5'], starred: ['h'] }), true);
  assert.equal(newsMatches({ title: 'Halo kommt', games: [] }, profile, new Map()), true);
});

test('Sortierwert und Countdown', () => {
  assert.ok(score({ ratings: { steam: { percent: 95, count: 5000 } } }) > score({ ratings: { steam: { percent: 100, count: 2 } } }));
  assert.equal(countdown({ date: '2026-12-25', datePrecision: 'day' }, '2026-12-22'), 'in 3 Tagen');
  assert.equal(countdown({ date: '2026-12-31', datePrecision: 'month' }, '2026-12-22'), '');
});
