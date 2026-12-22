import { XMLParser } from 'fast-xml-parser';
import * as cheerio from 'cheerio';
import { fetchText } from '../lib/http.js';
import { plainText, safeUrl } from '../lib/text.js';

/** Weitere Seiten einfach hier als Zeile ergänzen (RSS oder Atom). */
export const FEEDS = [
  { name: 'PlayStation Blog', official: true, lang: 'de', url: 'https://blog.de.playstation.com/feed/' },
  { name: 'Xbox Wire', official: true, lang: 'de', url: 'https://news.xbox.com/de-de/feed/' },
  { name: 'Eurogamer.de', lang: 'de', url: 'https://www.eurogamer.de/feed' },
  { name: 'GIGA Games', lang: 'de', url: 'https://www.giga.de/games/feed/' },
  { name: 'PLAY3', lang: 'de', url: 'https://www.play3.de/feed/' },
  { name: 'XboxDynasty', lang: 'de', url: 'https://www.xboxdynasty.de/feed/' },
  { name: 'IGN', lang: 'en', url: 'https://www.ign.com/rss/articles/feed' },
  { name: 'Gematsu', lang: 'en', url: 'https://www.gematsu.com/feed' },
  { name: 'Nintendo Life', lang: 'en', url: 'https://www.nintendolife.com/feeds/latest' },
  { name: 'Push Square', lang: 'en', url: 'https://www.pushsquare.com/feeds/latest' },
  { name: 'Pure Xbox', lang: 'en', url: 'https://www.purexbox.com/feeds/latest' },
];

const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@', processEntities: false, htmlEntities: false });
const list = (value) => (value == null ? [] : Array.isArray(value) ? value : [value]);
const textOf = (value) => String(value?.['#text'] ?? value ?? '').replace(/^<!\[CDATA\[|\]\]>$/g, '');
// Entities werden von plainText aufgelöst; die zweite Runde fängt doppelt kodierte ab.
const clean = (value, max) => plainText(plainText(textOf(value), 100_000), max);

export function parseFeed(xml, feed) {
  const doc = parser.parse(xml);
  const items = list(doc.rss?.channel?.item ?? doc.feed?.entry ?? doc['rdf:RDF']?.item);
  return items
    .map((item) => {
      const link = textOf(item.link?.['@href'] ?? list(item.link).find((l) => l['@rel'] !== 'self')?.['@href'] ?? item.link);
      const time = Date.parse(textOf(item.pubDate ?? item.published ?? item.updated ?? item['dc:date']));
      const media = item['media:content'] ?? item['media:thumbnail'] ?? item.enclosure;
      return {
        title: clean(item.title, 200),
        url: safeUrl(link.replace(/&amp;/g, '&')),
        date: Number.isNaN(time) ? null : new Date(time).toISOString(),
        summary: clean(item.description ?? item.summary, 220),
        image: safeUrl(textOf(list(media)[0]?.['@url']).replace(/&amp;/g, '&') || 'x:'),
        source: feed.name,
        official: Boolean(feed.official),
        lang: feed.lang,
      };
    })
    .filter((item) => item.title && item.url);
}

export function parseCallOfDuty(html) {
  const $ = cheerio.load(html);
  const seen = new Set();
  const items = [];
  $('a[aria-labelledby^="title-"]').each((_, el) => {
    const path = $(el).attr('href') ?? '';
    const date = path.match(/\/blog\/(\d{4})\/(\d{2})\//);
    const url = safeUrl($(el).attr('data-produrl') ?? path, 'https://www.callofduty.com');
    if (!date || !url || seen.has(url)) return;
    seen.add(url);
    const card = $(el).closest('.card-inner');
    const id = $(el).attr('aria-labelledby');
    const title = card.find('[id]').filter((__, node) => $(node).attr('id') === id).text().trim();
    if (!title) return;
    const day = card.find('.date-line').text().match(/\b(\d{1,2})[./]\s?(\d{1,2})[./]\s?\d{2,4}\b/);
    const image = $(el).find('img').attr('src');
    items.push({
      title: plainText(title, 200),
      url,
      // Die Seite nennt sicher nur Jahr und Monat (im Link); ohne Tagesangabe zählt der Monatserste.
      date: `${date[1]}-${date[2]}-${day ? day[1].padStart(2, '0') : '01'}T12:00:00.000Z`,
      summary: plainText(card.find('.excerpt, .card-description, p').first().text(), 220),
      image: image ? safeUrl(image, 'https://www.callofduty.com') : null,
      source: 'Call of Duty',
      official: true,
      lang: 'de',
    });
  });
  return items;
}

export async function fetchNews() {
  const sources = [
    ...FEEDS.map((feed) => ({ name: feed.name, load: async () => parseFeed(await fetchText(feed.url, { ttlHours: 1 }), feed) })),
    { name: 'Call of Duty', load: async () => parseCallOfDuty(await fetchText('https://www.callofduty.com/de/blog', { ttlHours: 1 })) },
  ];
  return Promise.all(
    sources.map(async ({ name, load }) => {
      try {
        const items = (await load()).slice(0, 30);
        if (!items.length) throw new Error('keine Einträge gefunden');
        return { name, ok: true, items };
      } catch (error) {
        return { name, ok: false, error: error.message, items: [] };
      }
    }),
  );
}
