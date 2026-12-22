import { mkdir, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { enrichFromSteam, fetchSteam } from './sources/steam.js';
import { fetchNintendo } from './sources/nintendo.js';
import { addCovers, fetchWikipedia } from './sources/wikipedia.js';
import { fetchNews } from './sources/news.js';
import { inWindow, linkNews, mergeGames, rankGames } from './merge.js';
import { titleKey } from './lib/text.js';

export const DATA_DIR = fileURLToPath(new URL('../site/data/', import.meta.url));
const MIN_GAMES = 100;

async function run(name, load, status, log) {
  try {
    const games = await load();
    if (!games.length) throw new Error('keine Einträge gefunden');
    status.push({ name, ok: true, count: games.length });
    log(`${name}: ${games.length}`);
    return games;
  } catch (error) {
    status.push({ name, ok: false, count: 0, error: error.message });
    log(`${name} ausgefallen: ${error.message}`);
    return [];
  }
}

/** PC-Spiele, für die noch keine andere Quelle ein Bild hat: erst die bekannten, dann die mit nahem Termin. */
export function needsSteam(games, others, now) {
  const covered = new Set(others.map((g) => titleKey(g.title)));
  const distance = (g) => (g.date ? Math.abs(Date.parse(g.date) - now) : Infinity);
  return games
    .filter((g) => g.platforms.includes('PC') && !covered.has(titleKey(g.title)))
    .sort((a, b) => Boolean(b.article) - Boolean(a.article) || distance(a) - distance(b) || 0);
}

async function writeJson(name, data) {
  const file = join(DATA_DIR, name);
  await writeFile(`${file}.tmp`, JSON.stringify(data));
  await rename(`${file}.tmp`, file);
}

export async function scrape({ now = new Date(), log = console.log } = {}) {
  const status = [];
  const newsPromise = fetchNews();
  const [wikipedia, nintendo] = await Promise.all([
    run('Wikipedia', async () => (await fetchWikipedia({ now, log })).filter((g) => inWindow(g, now)), status, log),
    run('Nintendo', () => fetchNintendo({ now }), status, log),
  ]);
  const steam = await run('Steam', () => fetchSteam({ log }), status, log);
  await enrichFromSteam(needsSteam(wikipedia, [...steam, ...nintendo], now), { log });

  const games = mergeGames([...steam, ...nintendo, ...wikipedia].filter((g) => inWindow(g, now)));
  if (games.length < MIN_GAMES) throw new Error(`Nur ${games.length} Spiele gefunden, alter Stand bleibt erhalten.`);

  const articles = new Map(wikipedia.filter((g) => g.article).map((g) => [g.links[0]?.url, g.article]));
  for (const game of games) {
    const link = game.links.find((l) => l.label === 'Wikipedia');
    if (link) game.article = articles.get(link.url);
  }
  await addCovers(games, { log });
  games.forEach((g) => delete g.article);

  const results = await newsPromise;
  for (const { name, ok, items, error } of results) status.push({ name, ok, count: items.length, ...(error && { error }) });
  const seen = new Set();
  const news = results
    .flatMap((r) => r.items)
    .filter((n) => !seen.has(n.url) && seen.add(n.url))
    .sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''));
  linkNews(games, news);
  rankGames(games, news);

  await mkdir(DATA_DIR, { recursive: true });
  await writeJson('games.json', games);
  await writeJson('news.json', news);
  await writeJson('status.json', { updated: new Date().toISOString(), sources: status });
  log(`Fertig: ${games.length} Spiele, ${news.length} Meldungen.`);
  return { games, news, status };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  scrape().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
