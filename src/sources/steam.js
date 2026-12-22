import * as cheerio from 'cheerio';
import { fetchJson } from '../lib/http.js';
import { parseDate } from '../lib/dates.js';
import { plainText, safeUrl, titleKey } from '../lib/text.js';

const STORE = 'https://store.steampowered.com';
const LOCALE = 'cc=de&l=german';
// Steam-Inhaltskennzeichen 3 und 4: Erotik.
const ADULT_DESCRIPTORS = [3, 4];

export function parseSearchResults(html) {
  const $ = cheerio.load(html);
  return $('a.search_result_row')
    .map((_, el) => {
      const row = $(el);
      const appId = Number(row.attr('data-ds-appid'));
      const title = row.find('.title').text().trim();
      const descriptors = JSON.parse(row.attr('data-ds-descids') ?? '[]');
      if (!appId || !title || descriptors.some((d) => ADULT_DESCRIPTORS.includes(d))) return null;
      const dateText = row.find('.search_released').text().trim();
      const tooltip = row.find('.search_review_summary').attr('data-tooltip-html') ?? '';
      const review = tooltip.match(/^(.*?)<br>\s*(\d+)\s*%\D+?([\d.,]+)/);
      return {
        appId,
        title,
        dateText,
        rating: review
          ? { label: review[1], percent: Number(review[2]), count: Number(review[3].replace(/\D/g, '')) }
          : null,
      };
    })
    .get()
    .filter(Boolean);
}

async function search(filter, pages, extra = '') {
  const results = [];
  for (let page = 0; page < pages; page++) {
    const url = `${STORE}/search/results/?filter=${filter}&category1=998&infinite=1&start=${page * 100}&count=100&${LOCALE}${extra}`;
    const data = await fetchJson(url);
    results.push(...parseSearchResults(data.results_html));
  }
  return results;
}

async function details(appId, ttlHours = 72) {
  const data = await fetchJson(`${STORE}/api/appdetails?appids=${appId}&${LOCALE}`, { ttlHours, retries: 2 });
  return data?.[appId]?.success ? data[appId].data : null;
}

/** Auswertungen aller Sprachen, aus dem Verlauf der Rezensionen summiert. */
export function sumReviews(histogram) {
  const rows = histogram?.results?.rollups ?? [];
  const up = rows.reduce((sum, r) => sum + r.recommendations_up, 0);
  const down = rows.reduce((sum, r) => sum + r.recommendations_down, 0);
  return up + down > 0 ? { percent: Math.round((up / (up + down)) * 100), count: up + down, label: null } : null;
}

const isAdult = (info) => info?.content_descriptors?.ids?.some((d) => ADULT_DESCRIPTORS.includes(d));

/** Die Trefferliste nennt die Wertung nicht immer; für erschienene Spiele wird sie nachgeholt. */
async function addRating(entry, info, log) {
  if (entry.rating || info.release_date?.coming_soon || !info.recommendations) return;
  try {
    entry.rating = sumReviews(await fetchJson(`${STORE}/appreviewhistogram/${entry.appId}?l=english`, { ttlHours: 72, retries: 1 }));
  } catch (error) {
    log(`Steam-Wertung ${entry.appId}: ${error.message}`);
  }
}

export function toGame(entry, info) {
  const url = `${STORE}/app/${entry.appId}/`;
  const parsed = parseDate(entry.dateText || info?.release_date?.date);
  const listed = ['windows', 'mac', 'linux'].filter((p) => info?.platforms?.[p]).map((p) => ({ windows: 'PC', mac: 'Mac', linux: 'Linux' })[p]);
  // Manche Einträge nennen gar kein Betriebssystem; im Steam-Shop heißt das in jedem Fall Rechner.
  const platforms = listed.length ? listed : ['PC'];
  return {
    title: entry.title.replace(/[®™©]/g, ''),
    date: parsed.date,
    datePrecision: parsed.precision,
    dateText: parsed.date ? null : entry.dateText || info?.release_date?.date || null,
    platforms,
    genres: (info?.genres ?? []).map((g) => g.description),
    developer: info?.developers?.join(', ') ?? null,
    publisher: info?.publishers?.join(', ') ?? null,
    description: info?.short_description ? plainText(info.short_description, 500) : null,
    image: safeUrl(info?.header_image ?? `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${entry.appId}/header.jpg`),
    screenshots: (info?.screenshots ?? []).slice(0, 4).map((s) => safeUrl(s.path_thumbnail)).filter(Boolean),
    price: info?.is_free ? 'Kostenlos' : info?.price_overview?.final_formatted ?? null,
    ratings: {
      ...(entry.rating && { steam: { ...entry.rating, url: `${url}#app_reviews_hash` } }),
      ...(info?.metacritic
        ? { metacritic: { score: info.metacritic.score, url: safeUrl(info.metacritic.url) } }
        : entry.metascore && { metacritic: { score: entry.metascore, url: null } }),
    },
    links: [{ label: 'Steam', url }],
    sources: ['Steam'],
    popularity: entry.popularity ?? 0,
  };
}

export async function fetchSteam({ detailLimit = 700, log = console.log } = {}) {
  const upcoming = await search('popularcomingsoon', 2);
  const fresh = await search('popularnew', 2, '&sort_by=Released_DESC');
  const top = await search('topsellers', 1);

  const entries = new Map();
  const add = (list, weight) =>
    list.forEach((entry, index) => {
      const popularity = Math.max(1, Math.round(weight * (1 - index / (list.length + 1))));
      const known = entries.get(entry.appId);
      if (!known || known.popularity < popularity) entries.set(entry.appId, { ...entry, popularity });
    });
  add(upcoming, 70);
  add(fresh, 45);
  add(top, 60);

  const list = [...entries.values()].sort((a, b) => b.popularity - a.popularity);
  const games = [];
  let failures = 0;
  for (const [index, entry] of list.entries()) {
    let info = null;
    // Nach mehreren Fehlschlägen in Folge nicht weiter gegen die Sperre laufen.
    if (index < detailLimit && failures < 5) {
      try {
        info = await details(entry.appId);
        failures = 0;
      } catch (error) {
        failures++;
        log(`Steam-Details ${entry.appId}: ${error.message}`);
      }
    }
    if (info && (info.type !== 'game' || isAdult(info))) continue;
    if (info) await addRating(entry, info, log);
    games.push(toGame(entry, info));
    if ((index + 1) % 50 === 0) log(`Steam: ${index + 1}/${list.length}`);
  }
  return games;
}

const COMPANY_FILLER = new Set(['the', 'games', 'game', 'studio', 'studios', 'entertainment', 'interactive', 'software', 'digital', 'publishing', 'inc', 'ltd', 'llc', 'co', 'gmbh', 'corporation', 'team', 'and']);
const companyWords = (...names) => new Set(titleKey(names.filter(Boolean).join(' ')).split(' ').filter((w) => w.length > 1 && !COMPANY_FILLER.has(w)));

/** Gleicher Name reicht nicht: Termin oder Hersteller müssen auch passen. */
export function sameGame(game, info) {
  const released = parseDate(info.release_date?.date).date;
  if (game.date && released && Math.abs(Date.parse(game.date) - Date.parse(released)) <= 183 * 86_400_000) return true;
  // Neuauflagen heißen oft wie das Original, dort zählt nur der Termin.
  if (/remake|remaster/i.test(game.kind ?? '')) return Boolean(info.release_date?.coming_soon);
  const theirs = companyWords(...(info.developers ?? []), ...(info.publishers ?? []));
  return [...companyWords(game.developer, game.publisher)].some((word) => theirs.has(word));
}

/** Füllt Lücken eines Eintrags mit Steam-Angaben; Termin, Titel und Plattformen bleiben. */
export function enrich(game, steam) {
  game.image ??= steam.image;
  game.description ??= steam.description;
  game.price ??= steam.price;
  game.developer ??= steam.developer;
  game.publisher ??= steam.publisher;
  if (!game.screenshots.length) game.screenshots = steam.screenshots;
  game.genres = [...new Set([...game.genres, ...steam.genres])];
  game.ratings = { ...steam.ratings, ...game.ratings };
  game.links = [...steam.links, ...game.links.filter((l) => l.label !== 'Steam')];
  game.sources = [...new Set([...game.sources, 'Steam'])];
  return game;
}

/**
 * Sucht Spiele aus anderen Quellen auf Steam und ergänzt Bild, Beschreibung und Wertung.
 * Nach `minutes` ist Schluss; der Rest kommt beim nächsten Lauf dran, das bereits Geholte bleibt zwischengespeichert.
 */
export async function enrichFromSteam(games, { minutes = 40, log = console.log } = {}) {
  const deadline = Date.now() + minutes * 60_000;
  const week = 168;
  let found = 0;
  let failures = 0;
  for (const [index, game] of games.entries()) {
    if (Date.now() > deadline || failures >= 5) {
      log(`Steam-Ergänzung nach ${index} von ${games.length} beendet, Rest beim nächsten Lauf.`);
      break;
    }
    try {
      const url = `${STORE}/api/storesearch/?term=${encodeURIComponent(game.title)}&${LOCALE}`;
      const data = await fetchJson(url, { ttlHours: week, retries: 2 });
      const hit = (data.items ?? []).find((item) => item.type === 'app' && titleKey(item.name) === titleKey(game.title));
      const info = hit ? await details(hit.id, week) : null;
      failures = 0;
      if (info && info.type === 'game' && !isAdult(info) && sameGame(game, info)) {
        const entry = { appId: hit.id, title: hit.name, dateText: '', metascore: Number(hit.metascore) || null };
        await addRating(entry, info, log);
        enrich(game, toGame(entry, info));
        found++;
      }
    } catch (error) {
      failures++;
      log(`Steam-Suche „${game.title}“: ${error.message}`);
    }
    if ((index + 1) % 50 === 0) log(`Steam-Ergänzung: ${index + 1}/${games.length}, ${found} gefunden`);
  }
  log(`Steam-Ergänzung: ${found} Spiele ergänzt.`);
  return found;
}
