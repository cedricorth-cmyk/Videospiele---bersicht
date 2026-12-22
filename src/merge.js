import { titleKey } from './lib/text.js';
import { normalizeGenres } from './lib/genres.js';
import { canonical } from '../site/match.js';

const PRECISION = { day: 4, month: 3, quarter: 2, year: 1, tba: 0 };
// Welche Quelle gewinnt, wenn zwei etwas zum selben Feld sagen.
const PRIORITY = { Nintendo: 3, Steam: 2, Wikipedia: 1 };
const union = (a, b) => [...new Set([...a, ...b])];

function combine(a, b) {
  const [first, second] = PRIORITY[a.sources[0]] >= PRIORITY[b.sources[0]] ? [a, b] : [b, a];
  const merged = { ...second, ...Object.fromEntries(Object.entries(first).filter(([, v]) => v != null && v !== '')) };
  // Genauester Termin gewinnt; bei gleicher Genauigkeit der spätere (Nachträge wie Ports ändern sonst den Start).
  const dated = PRECISION[second.datePrecision] > PRECISION[first.datePrecision] ? second : first;
  Object.assign(merged, { date: dated.date, datePrecision: dated.datePrecision });
  merged.platforms = union(a.platforms, b.platforms);
  merged.genres = union(a.genres, b.genres);
  merged.screenshots = (first.screenshots.length ? first : second).screenshots;
  merged.ratings = { ...second.ratings, ...first.ratings };
  merged.links = [...first.links, ...second.links.filter((l) => !first.links.some((f) => f.label === l.label))];
  merged.sources = union(a.sources, b.sources);
  merged.popularity = Math.max(a.popularity, b.popularity) + 5;
  return merged;
}

/** Derselbe Titel gilt als dasselbe Spiel, wenn die Termine höchstens ein halbes Jahr auseinanderliegen. */
function sameRelease(a, b) {
  if (!a.date || !b.date) return true;
  const vague = [a, b].some((g) => g.datePrecision === 'year');
  if (vague && a.date.slice(0, 4) === b.date.slice(0, 4)) return true;
  return Math.abs(Date.parse(a.date) - Date.parse(b.date)) <= 183 * 86_400_000;
}

export function mergeGames(games) {
  const byKey = new Map();
  for (const game of games) {
    const key = titleKey(game.title);
    if (!key) continue;
    const bucket = byKey.get(key) ?? byKey.set(key, []).get(key);
    const index = bucket.findIndex((other) => sameRelease(other, game));
    if (index < 0) bucket.push(game);
    else bucket[index] = combine(bucket[index], game);
  }
  return [...byKey.entries()].flatMap(([key, bucket]) =>
    bucket.map((game, i) => {
      const { article, ...rest } = game;
      const id = key.replace(/ /g, '-');
      return { id: bucket.length > 1 ? `${id}-${i + 1}` : id, ...rest, genres: normalizeGenres(rest.genres) };
    }),
  );
}

/** Behält kommende Spiele und solche, die in den letzten `pastDays` Tagen erschienen sind. */
export function inWindow(game, now = new Date(), pastDays = 90) {
  if (!game.date) return true;
  return game.date >= new Date(now - pastDays * 86_400_000).toISOString().slice(0, 10);
}

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Ordnet Meldungen den Spielen zu, deren Titel in der Überschrift steht. */
export function linkNews(games, news) {
  const candidates = games
    .map((game) => ({ game, key: canonical(titleKey(game.title)) }))
    // Kurze Einwort-Titel („Control“) treffen zu oft zufällig.
    .filter(({ key }) => key.length >= 10 || (key.includes(' ') && key.length >= 6))
    .map((c) => ({ ...c, pattern: new RegExp(`(^| )${escape(c.key)}( |$)`) }));
  for (const item of news) {
    const headline = canonical(titleKey(item.title));
    const hits = candidates.filter((c) => c.pattern.test(headline));
    // „Zelda: Teil 2“ soll nicht zusätzlich am Vorgänger „Zelda“ hängen.
    item.games = hits.filter((h) => !hits.some((o) => o.key.length > h.key.length && h.pattern.test(o.key))).map((h) => h.game.id);
  }
  return news;
}

/** Beachtung: viele Meldungen und Rezensionen schieben ein Spiel nach vorn. */
export function rankGames(games, news) {
  const mentions = new Map();
  for (const item of news) for (const id of item.games ?? []) mentions.set(id, (mentions.get(id) ?? 0) + 1);
  for (const game of games) {
    const reviews = game.ratings.steam?.count ?? 0;
    game.popularity += 12 * Math.min(mentions.get(game.id) ?? 0, 8) + Math.round(15 * Math.log10(reviews + 1));
  }
  return games;
}
