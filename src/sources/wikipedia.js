import { fetchJson, fetchText } from '../lib/http.js';
import { parseDate } from '../lib/dates.js';
import { safeUrl } from '../lib/text.js';

const WIKI = 'https://en.wikipedia.org';

const PLATFORMS = {
  WIN: 'PC', OSX: 'Mac', LIN: 'Linux', PS4: 'PS4', PS5: 'PS5', PSVR: 'PS VR', PSVR2: 'PS VR', XBO: 'Xbox One',
  'XBX/S': 'Xbox Series', NS: 'Switch', NS2: 'Switch 2', iOS: 'iOS', DROID: 'Android', Quest: 'Quest', Luna: 'Luna',
};

const GENRES = {
  Action: 'Action', 'Action RPG': 'Rollenspiel', RPG: 'Rollenspiel', 'Tactical RPG': 'Rollenspiel',
  'Action-adventure': 'Abenteuer', Adventure: 'Abenteuer', 'Graphic adventure': 'Abenteuer', 'Narrative adventure': 'Abenteuer',
  FPS: 'Shooter', TPS: 'Shooter', Shooter: 'Shooter', 'Hero shooter': 'Shooter', 'Tactical shooter': 'Shooter',
  Platformer: 'Jump ’n’ Run', Racing: 'Rennspiele', Sports: 'Sport', Fighting: 'Kampf', Puzzle: 'Puzzle',
  Simulation: 'Simulation', 'Life sim': 'Simulation', 'Business sim': 'Simulation', Farming: 'Simulation',
  Strategy: 'Strategie', RTS: 'Strategie', TBS: 'Strategie', TBT: 'Strategie', 'Tower defense': 'Strategie', '4X': 'Strategie',
  Horror: 'Horror', 'Survival horror': 'Horror', Survival: 'Survival',
};

/** Entfernt Wiki-Markup und lässt den sichtbaren Text übrig. */
export function cleanWiki(value) {
  let text = String(value)
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<ref[^>]*\/>/g, '')
    .replace(/<ref[\s\S]*?<\/ref>/g, '')
    .replace(/\{\{(?:efn|refn|sfn|cite)[^{}]*(\{\{[^{}]*\}\}[^{}]*)*\}\}/gi, '')
    .replace(/\{\{sort\|[^|{}]*\|/gi, '{{_|')
    .replace(/\{\{vgrelease\|/gi, '{{_|');
  // Vorlagen von innen nach außen auf ihren letzten Wert reduzieren.
  let previous;
  do {
    previous = text;
    text = text.replace(/\{\{([^{}]*)\}\}/g, (_, body) => body.replace(/\[\[([^\]|]*\|)?([^\]]*)\]\]/g, '$2').split('|').at(-1));
  } while (text !== previous);
  return text
    .replace(/\[\[([^\]|]*\|)?([^\]]*)\]\]/g, '$2')
    .replace(/'{2,}/g, '')
    .replace(/<br\s*\/?>/gi, ', ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Zerlegt eine Tabellenzeile an `||` bzw. `!!`, aber nicht innerhalb von Vorlagen und Links. */
function splitCells(line) {
  const cells = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < line.length; i++) {
    const pair = line.slice(i, i + 2);
    if (pair === '{{' || pair === '[[') { depth++; i++; }
    else if (pair === '}}' || pair === ']]') { depth--; i++; }
    else if (depth === 0 && (pair === '||' || pair === '!!')) { cells.push(line.slice(start, i)); start = i + 2; i++; }
  }
  cells.push(line.slice(start));
  return cells;
}

function parseCell(raw) {
  // „rowspan="2" | Inhalt“: Attribute stehen vor dem ersten einzelnen Strich.
  const match = raw.match(/^((?:\s*[\w-]+\s*=\s*(?:"[^"]*"|[^\s|[{]+))+)\s*\|(?!\|)([\s\S]*)$/);
  const attrs = match?.[1] ?? '';
  return {
    value: (match ? match[2] : raw).trim(),
    rowspan: Number(attrs.match(/rowspan\s*=\s*"?(\d+)/)?.[1] ?? 1),
    colspan: Number(attrs.match(/colspan\s*=\s*"?(\d+)/)?.[1] ?? 1),
  };
}

/** Liest alle Wikitabellen als Zeilen mit aufgelösten rowspan/colspan. */
export function parseTables(wikitext) {
  const tables = [];
  for (const [, body] of wikitext.matchAll(/\{\|[^\n]*wikitable[^\n]*\n([\s\S]*?)\n\|\}/g)) {
    const rawRows = [[]];
    for (const line of body.split('\n')) {
      const row = rawRows.at(-1);
      if (line.startsWith('|-')) rawRows.push([]);
      else if (line.startsWith('|') || line.startsWith('!')) {
        row.push(...splitCells(line.slice(1)).map((c) => ({ header: line[0] === '!', raw: c })));
      } else if (row.length) row.at(-1).raw += `\n${line}`;
    }
    const carried = [];
    let header = null;
    const rows = [];
    for (const raw of rawRows) {
      if (!raw.length) continue;
      if (raw.every((c) => c.header)) {
        header ??= raw.map((c) => cleanWiki(parseCell(c.raw).value));
        continue;
      }
      const cells = [];
      let next = 0;
      for (let column = 0; column < (header?.length ?? raw.length); column++) {
        if (carried[column]?.left > 0) {
          cells[column] = carried[column].value;
          carried[column].left--;
          continue;
        }
        if (next >= raw.length) continue;
        const cell = parseCell(raw[next++].raw);
        for (let k = 0; k < cell.colspan; k++) {
          cells[column + k] = cell.value;
          if (cell.rowspan > 1) carried[column + k] = { value: cell.value, left: cell.rowspan - 1 };
        }
        column += cell.colspan - 1;
      }
      rows.push(cells);
    }
    if (header) tables.push({ header, rows });
  }
  return tables;
}

function releaseDate(cell, year) {
  const dts = cell.match(/\{\{dts\|([^{}]*)\}\}/i)?.[1];
  if (dts) {
    const parts = dts.split('|').filter((p) => !p.includes('='));
    if (/^\d{4}$/.test(parts[0]) && parts.length >= 2) {
      const [y, m, d] = parts.map(Number);
      const date = `${y}-${String(m).padStart(2, '0')}-${String(d ?? new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`;
      return { date, precision: d ? 'day' : 'month' };
    }
    return parseDate(/\d{4}/.test(parts[0]) ? parts[0] : `${parts[0]} ${year}`);
  }
  const text = cleanWiki(cell);
  if (/^(tba|unscheduled)?$/i.test(text)) return { date: null, precision: 'tba' };
  return parseDate(/\d{4}/.test(text) ? text : `${text} ${year}`);
}

export function parseReleaseList(wikitext, year) {
  const games = [];
  for (const { header, rows } of parseTables(wikitext)) {
    const column = (name) => header.findIndex((h) => h.toLowerCase().startsWith(name));
    const at = {
      date: column('release'), title: column('title'), platforms: column('platform'), type: column('type'),
      genre: column('genre'), developer: column('developer'), publisher: column('publisher'),
    };
    if (at.title < 0 || at.platforms < 0) continue;
    for (const row of rows) {
      const get = (key) => (at[key] >= 0 ? row[at[key]] ?? '' : '');
      const titleCell = get('title');
      const title = cleanWiki(titleCell);
      const platforms = [...new Set(cleanWiki(get('platforms')).split(/\s*,\s*/).map((p) => PLATFORMS[p]).filter(Boolean))];
      if (!title || !platforms.length) continue;
      const article = titleCell.match(/\[\[([^\]|#]+)(?:\|[^\]]*)?\]\]/)?.[1]?.trim() ?? null;
      const { date, precision } = releaseDate(get('date'), year);
      const kind = cleanWiki(get('type'));
      games.push({
        title,
        date,
        datePrecision: precision,
        dateText: null,
        platforms,
        genres: [...new Set(cleanWiki(get('genre')).split(/\s*,\s*/).map((g) => GENRES[g] ?? g).filter(Boolean))],
        developer: cleanWiki(get('developer')) || null,
        publisher: cleanWiki(get('publisher')) || null,
        kind: kind && kind !== 'Original' ? kind : null,
        description: null,
        image: null,
        screenshots: [],
        price: null,
        ratings: {},
        links: article ? [{ label: 'Wikipedia', url: safeUrl(`${WIKI}/wiki/${encodeURIComponent(article.replace(/ /g, '_'))}`) }] : [],
        sources: ['Wikipedia'],
        // Ein eigener Artikel zeigt, dass das Spiel Beachtung findet.
        popularity: article ? 55 : 15,
        article,
      });
    }
  }
  return games;
}

export async function fetchWikipedia({ now = new Date(), log = console.log } = {}) {
  const years = [now.getUTCFullYear(), now.getUTCFullYear() + 1];
  const games = [];
  for (const year of years) {
    try {
      const text = await fetchText(`${WIKI}/w/index.php?title=List_of_video_games_released_in_${year}&action=raw`, { ttlHours: 12 });
      games.push(...parseReleaseList(text, year));
    } catch (error) {
      if (year === years[0]) throw error;
      log(`Wikipedia ${year}: ${error.message}`);
    }
  }
  return games;
}

/** Ergänzt fehlende Titelbilder aus den Wikipedia-Artikeln (bis zu 50 je Anfrage). */
export async function addCovers(games, { log = console.log } = {}) {
  const missing = games.filter((g) => !g.image && g.article);
  const articles = [...new Set(missing.map((g) => g.article))];
  const images = new Map();
  for (let i = 0; i < articles.length; i += 50) {
    const params = new URLSearchParams({
      action: 'query', format: 'json', redirects: '1', prop: 'pageimages', piprop: 'thumbnail', pithumbsize: '460',
      pilicense: 'any', pilimit: '50', titles: articles.slice(i, i + 50).join('|'),
    });
    try {
      const { query = {} } = await fetchJson(`${WIKI}/w/api.php?${params}`, { ttlHours: 72 });
      const renamed = new Map();
      for (const { from, to } of [...(query.normalized ?? []), ...(query.redirects ?? [])]) renamed.set(from, to);
      const byTitle = new Map(Object.values(query.pages ?? {}).map((p) => [p.title, p.thumbnail?.source]));
      for (const article of articles.slice(i, i + 50)) {
        let name = article;
        for (let hop = 0; hop < 3 && renamed.has(name); hop++) name = renamed.get(name);
        if (byTitle.get(name)) images.set(article, safeUrl(byTitle.get(name)));
      }
    } catch (error) {
      log(`Wikipedia-Bilder: ${error.message}`);
      break;
    }
  }
  for (const game of missing) game.image = images.get(game.article) ?? null;
}
