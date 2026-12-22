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

async function details(appId) {
  const data = await fetchJson(`${STORE}/api/appdetails?appids=${appId}&${LOCALE}`, { ttlHours: 72, retries: 2 });
  return data?.[appId]?.success ? data[appId].data : null;
}

/** Auswertungen aller Sprachen, aus dem Verlauf der Rezensionen summiert. */
export function sumReviews(histogram) {
  const rows = histogram?.results?.rollups ?? [];
  const up = rows.reduce((sum, r) => sum + r.recommendations_up, 0);
  const down = rows.reduce((sum, r) => sum + r.recommendations_down, 0);
  return up + down > 0 ? { percent: Math.round((up / (up + down)) * 100), count: up + down, label: null } : null;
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

/** Findet auf Steam das Spiel zu einem Titel aus einer anderen Quelle. */
async function findByTitle(title) {
  const data = await fetchJson(`${STORE}/api/storesearch/?term=${encodeURIComponent(title)}&${LOCALE}`, { ttlHours: 48, retries: 1 });
  const hit = (data.items ?? []).find((item) => item.type === 'app' && titleKey(item.name) === titleKey(title));
  return hit ? { appId: hit.id, title: hit.name, dateText: '', metascore: Number(hit.metascore) || null } : null;
}

export async function fetchSteam({ lookupTitles = [], detailLimit = 700, log = console.log } = {}) {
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

  // Große Titel anderer Quellen nachschlagen: liefert Bild und Wertung.
  for (const title of lookupTitles) {
    try {
      const hit = await findByTitle(title);
      if (!hit) continue;
      const known = entries.get(hit.appId);
      entries.set(hit.appId, known ? { ...known, metascore: hit.metascore, popularity: Math.max(known.popularity, 80) } : { ...hit, popularity: 80 });
    } catch (error) {
      log(`Steam-Suche „${title}“: ${error.message}`);
    }
  }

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
    if (info && (info.type !== 'game' || info.content_descriptors?.ids?.some((d) => ADULT_DESCRIPTORS.includes(d)))) continue;
    if (info && !entry.rating && !info.release_date?.coming_soon && info.recommendations) {
      try {
        entry.rating = sumReviews(await fetchJson(`${STORE}/appreviewhistogram/${entry.appId}?l=english`, { ttlHours: 24, retries: 1 }));
      } catch (error) {
        log(`Steam-Wertung ${entry.appId}: ${error.message}`);
      }
    }
    games.push(toGame(entry, info));
    if ((index + 1) % 50 === 0) log(`Steam: ${index + 1}/${list.length}`);
  }
  return games;
}
