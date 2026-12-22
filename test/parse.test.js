import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseDate } from '../src/lib/dates.js';
import { plainText, safeUrl, titleKey } from '../src/lib/text.js';
import { parseReleaseList } from '../src/sources/wikipedia.js';
import { enrich, parseSearchResults, sameGame, sumReviews, toGame as steamGame } from '../src/sources/steam.js';
import { toGame as nintendoGame } from '../src/sources/nintendo.js';
import { parseCallOfDuty, parseFeed } from '../src/sources/news.js';

test('Terminangaben in Deutsch und Englisch', () => {
  assert.deepEqual(parseDate('14. Jan. 2027'), { date: '2027-01-14', precision: 'day' });
  assert.deepEqual(parseDate('3. März 2027'), { date: '2027-03-03', precision: 'day' });
  assert.deepEqual(parseDate('Februar 2027'), { date: '2027-02-28', precision: 'month' });
  assert.deepEqual(parseDate('Q2 2027'), { date: '2027-06-30', precision: 'quarter' });
  assert.deepEqual(parseDate('2027'), { date: '2027-12-31', precision: 'year' });
  assert.deepEqual(parseDate('4. Mrz. 2025'), { date: '2025-03-04', precision: 'day' });
  assert.deepEqual(parseDate('1. Quartal 2027'), { date: '2027-03-31', precision: 'quarter' });
  assert.deepEqual(parseDate('Demnächst'), { date: null, precision: 'tba' });
});

test('Wikipedia-Liste mit rowspan, colspan und Markup', async () => {
  const text = await readFile(new URL('./fixtures/wiki-list.txt', import.meta.url), 'utf8');
  const [first, second, third, fourth] = parseReleaseList(text, 2027);
  assert.equal(first.title, 'Armatus');
  assert.equal(first.date, '2027-01-07');
  assert.deepEqual(first.platforms, ['PC', 'Switch 2', 'PS5', 'Xbox Series']);
  assert.equal(first.developer, 'Counterplay Games');
  assert.equal(second.title, 'The Kingdom: Yeon');
  // Link auf einen Abschnitt eines anderen Artikels: kein eigener Artikel, also kein fremdes Bild.
  assert.equal(second.article, null);
  assert.equal(second.publisher, 'Nexon');
  assert.deepEqual(second.platforms, ['PC', 'iOS']);
  assert.equal(third.title, 'Second Game');
  assert.equal(third.date, '2027-02-12');
  assert.equal(third.kind, 'Remake');
  assert.equal(fourth.date, null);
});

test('Steam-Trefferliste: Wertung lesen, Erotik auslassen', () => {
  const row = (id, desc, title) => `<a class="search_result_row" data-ds-appid="${id}" data-ds-descids="${desc}">
    <span class="title">${title}</span><div class="search_released">14. Jan. 2027</div>
    <span class="search_review_summary" data-tooltip-html="Sehr positiv&lt;br&gt;92 % der 1.234 Nutzerrezensionen"></span></a>`;
  const result = parseSearchResults(row(1, '[5]', 'Spiel®') + row(2, '[3]', 'Nein'));
  assert.equal(result.length, 1);
  assert.deepEqual(result[0].rating, { label: 'Sehr positiv', percent: 92, count: 1234 });
  const game = steamGame(result[0], null);
  assert.equal(game.title, 'Spiel');
  assert.equal(game.date, '2027-01-14');
  assert.equal(game.ratings.steam.url, 'https://store.steampowered.com/app/1/#app_reviews_hash');
});

test('Steam ohne Betriebssystem-Angabe zählt als PC', () => {
  const game = steamGame({ appId: 3, title: 'X', dateText: '', rating: null }, { platforms: { windows: false, mac: false, linux: false } });
  assert.deepEqual(game.platforms, ['PC']);
});

test('Steam-Rezensionen werden summiert', () => {
  const rollups = [{ recommendations_up: 30, recommendations_down: 10 }, { recommendations_up: 45, recommendations_down: 15 }];
  assert.deepEqual(sumReviews({ results: { rollups } }), { percent: 75, count: 100, label: null });
  assert.equal(sumReviews({ results: { rollups: [] } }), null);
});

test('Steam-Treffer zählt nur, wenn Termin oder Hersteller passen', () => {
  const game = { date: '2027-03-01', developer: 'Nordlicht Studios', publisher: null, kind: null };
  const info = (date, developer) => ({ release_date: { date }, developers: [developer] });
  assert.equal(sameGame(game, info('5. März 2027', 'Andere')), true);
  assert.equal(sameGame(game, info('5. März 2019', 'Nordlicht')), true);
  assert.equal(sameGame(game, info('5. März 2019', 'Ganz Andere Studios')), false);
  assert.equal(sameGame({ ...game, kind: 'Remake' }, info('5. März 2001', 'Nordlicht')), false);
});

test('Ergänzen füllt Lücken und lässt den Termin stehen', () => {
  const game = { title: 'X', date: '2027-03-01', platforms: ['PS5', 'PC'], genres: ['Action'], screenshots: [], ratings: {}, links: [], sources: ['Wikipedia'], image: null, description: null };
  enrich(game, steamGame({ appId: 7, title: 'X', dateText: '1. Jan. 2020', rating: { percent: 80, count: 10 } }, null));
  assert.equal(game.date, '2027-03-01');
  assert.match(game.image, /apps\/7\/header\.jpg/);
  assert.equal(game.ratings.steam.percent, 80);
  assert.deepEqual(game.sources, ['Wikipedia', 'Steam']);
  assert.deepEqual(game.platforms, ['PS5', 'PC']);
});

test('Nintendo: Platzhalterdatum heißt Termin offen', () => {
  const game = nintendoGame({ title: 'X', dates_released_dts: ['2050-12-31T00:00:00Z'], pretty_date_s: 'n. n. b.', system_names_txt: ['Nintendo Switch 2'] });
  assert.equal(game.date, null);
  assert.equal(game.dateText, 'n. n. b.');
  assert.deepEqual(game.platforms, ['Switch 2']);
  assert.deepEqual(game.links, []);
});

test('RSS wird zu Text ohne HTML und ohne gefährliche Links', () => {
  const xml = `<rss><channel>
    <item><title>Neues &amp;#8222;Zelda&amp;#8220;</title><link>https://example.org/a</link>
      <pubDate>Tue, 22 Dec 2026 16:00:00 +0000</pubDate><description><![CDATA[<p>Hallo <script>x()</script><b>Welt</b></p>]]></description></item>
    <item><title>Böse</title><link>javascript:alert(1)</link></item>
  </channel></rss>`;
  const items = parseFeed(xml, { name: 'Test', lang: 'de' });
  assert.equal(items.length, 1);
  assert.equal(items[0].title, 'Neues „Zelda“');
  assert.equal(items[0].summary, 'Hallo Welt');
  assert.equal(items[0].date, '2026-12-22T16:00:00.000Z');
});

test('Call-of-Duty-Blog', () => {
  const html = `<div class="card-inner">
    <a href="/blog/2026/12/neu" data-produrl="https://www.callofduty.com/de/blog/2026/12/neu" aria-labelledby="title-x"><img src="/bild.jpg"></a>
    <div class="text"><h3 id="title-x">Neue Season</h3></div></div>`;
  const [item] = parseCallOfDuty(html);
  assert.equal(item.title, 'Neue Season');
  assert.equal(item.url, 'https://www.callofduty.com/de/blog/2026/12/neu');
  assert.equal(item.image, 'https://www.callofduty.com/bild.jpg');
  assert.match(item.date, /^2026-12-/);
});

test('Hilfsfunktionen', () => {
  assert.equal(titleKey('Pokémon™ – Deluxe Edition'), 'pokemon');
  assert.equal(plainText('a&nbsp;<br>b'), 'a b');
  assert.equal(safeUrl('javascript:alert(1)'), null);
});
