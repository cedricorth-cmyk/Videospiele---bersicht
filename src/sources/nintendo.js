import { fetchJson } from '../lib/http.js';
import { plainText, safeUrl } from '../lib/text.js';

const SEARCH = 'https://searching.nintendo-europe.com/de/select';

export function toGame(doc) {
  const iso = doc.dates_released_dts?.[0]?.slice(0, 10);
  // Weit in der Zukunft liegende Daten sind Platzhalter für „noch offen“.
  const known = iso && iso < '2040';
  const exact = /^\d{2}\.\d{2}\.\d{4}$/.test(doc.pretty_date_s ?? '');
  const price = doc.price_lowest_f;
  return {
    title: doc.title.replace(/[®™©]/g, ''),
    date: known ? iso : null,
    datePrecision: known ? (exact ? 'day' : 'month') : 'tba',
    dateText: known ? null : doc.pretty_date_s ?? null,
    platforms: (doc.system_names_txt ?? ['Nintendo Switch']).map((name) => (name.includes('2') ? 'Switch 2' : 'Switch')),
    genres: doc.pretty_game_categories_txt ?? [],
    developer: doc.developer ?? null,
    publisher: doc.publisher ?? null,
    description: doc.excerpt ? plainText(doc.excerpt, 500) : null,
    image: safeUrl(doc.image_url_h2x1_s ?? doc.image_url_sq_s ?? doc.image_url ?? 'x:', 'https://www.nintendo.com'),
    screenshots: [],
    price: price > 0 ? `${price.toFixed(2).replace('.', ',')} €` : price === 0 ? 'Kostenlos' : null,
    ratings: {},
    links: doc.url ? [{ label: 'Nintendo eShop', url: safeUrl(doc.url, 'https://www.nintendo.com') }] : [],
    sources: ['Nintendo'],
    // Handelsversionen sind meist die größeren Produktionen.
    popularity: doc.physical_version_b ? 35 : 5,
  };
}

async function query(filter, sort, rows) {
  const params = new URLSearchParams({
    q: '*',
    fq: `type:GAME AND system_type:nintendoswitch* AND ${filter}`,
    sort,
    rows: String(rows),
    wt: 'json',
  });
  const data = await fetchJson(`${SEARCH}?${params}`);
  return data.response.docs;
}

export async function fetchNintendo({ now = new Date(), pastDays = 90 } = {}) {
  const today = now.toISOString().slice(0, 10);
  const from = new Date(now - pastDays * 86_400_000).toISOString().slice(0, 10);
  const upcoming = await query(`dates_released_dts:[${today}T00:00:00Z TO 2039-12-31T00:00:00Z]`, 'dates_released_dts asc', 300);
  const recent = await query(
    `dates_released_dts:[${from}T00:00:00Z TO ${today}T00:00:00Z] AND physical_version_b:true`,
    'dates_released_dts desc',
    200,
  );
  return [...upcoming, ...recent].map(toGame);
}
