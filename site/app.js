import { countdown, hasWords, matchesInterests, newsMatches, score } from './match.js';

const PAGE = 60;
const KINDS = { 'Full release': 'Vollversion', 'Early access': 'Early Access', Expansion: 'Erweiterung', Compilation: 'Sammlung' };
const STORAGE = 'release-radar';
const $ = (selector) => document.querySelector(selector);
const today = new Date().toLocaleDateString('sv-SE');

const state = { tab: 'upcoming', limit: PAGE, games: [], news: [], byId: new Map(), profile: loadProfile() };

function loadProfile() {
  const empty = { keywords: [], platforms: [], genres: [], starred: [] };
  try {
    return { ...empty, ...JSON.parse(localStorage.getItem(STORAGE)) };
  } catch {
    return empty;
  }
}
function saveProfile() {
  try {
    localStorage.setItem(STORAGE, JSON.stringify(state.profile));
  } catch {
    /* Privatmodus: gilt dann nur bis zum Neuladen. */
  }
}

/** Baut Elemente immer über textContent, fremde Texte werden nie als HTML gelesen. */
function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value == null || value === false) continue;
    if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else if (key in el) el[key] = value;
    else el.setAttribute(key, value);
  }
  el.append(...children.flat(Infinity).filter((c) => c != null && c !== false && c !== ''));
  return el;
}
const link = (url, ...children) => h('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, ...children);

const formatDay = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString('de-DE', { day: 'numeric', month: 'short', year: 'numeric' });
const formatMonth = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString('de-DE', { month: 'long', year: 'numeric' });

function dateLabel(game) {
  if (!game.date) return game.dateText || 'Termin offen';
  if (game.datePrecision === 'day') return formatDay(game.date);
  if (game.datePrecision === 'month') return formatMonth(game.date);
  if (game.datePrecision === 'quarter') return `Q${Math.ceil(Number(game.date.slice(5, 7)) / 3)} ${game.date.slice(0, 4)}`;
  return game.date.slice(0, 4);
}

function groupLabel(game) {
  if (!game.date || game.datePrecision === 'year') return game.date ? `Irgendwann ${game.date.slice(0, 4)}` : 'Termin offen';
  return game.datePrecision === 'quarter' ? dateLabel(game) : formatMonth(game.date);
}

const isReleased = (g) => Boolean(g.date) && (g.date < today || (g.date === today && g.datePrecision === 'day'));

function image(game, className) {
  const fallback = () => h('div', { className: `${className} placeholder` }, game.title);
  if (!game.image) return fallback();
  const img = h('img', { className, src: game.image, alt: '', loading: 'lazy' });
  img.addEventListener('error', () => img.replaceWith(fallback()), { once: true });
  return img;
}

function ratingBadges(game) {
  const { steam, metacritic } = game.ratings;
  const tone = (value) => (value >= 75 ? 'good' : value >= 50 ? 'mixed' : 'bad');
  return [
    steam && h('span', { className: `badge ${tone(steam.percent)}`, title: `${steam.count.toLocaleString('de-DE')} Steam-Rezensionen` }, `Steam ${steam.percent} %`),
    metacritic && h('span', { className: `badge ${tone(metacritic.score)}`, title: 'Metacritic (PC)' }, `Metacritic ${metacritic.score}`),
  ];
}

function starButton(game) {
  const on = state.profile.starred.includes(game.id);
  return h('button', {
    className: `star${on ? ' on' : ''}`,
    title: on ? 'Von der Merkliste nehmen' : 'Auf die Merkliste',
    'aria-label': `${game.title}: ${on ? 'von der Merkliste nehmen' : 'merken'}`,
    'aria-pressed': String(on),
    onclick: (event) => {
      const list = state.profile.starred;
      state.profile.starred = list.includes(game.id) ? list.filter((id) => id !== game.id) : [...list, game.id];
      saveProfile();
      event.currentTarget.replaceWith(starButton(game));
      updateMineCount();
      if (state.tab === 'mine') render();
    },
  }, on ? '★' : '☆');
}

function card(game) {
  return h('article', { className: 'card' },
    h('button', { className: 'open', 'aria-label': `Details zu ${game.title}`, onclick: () => showDetails(game) }, image(game, 'cover')),
    h('div', { className: 'body' },
      h('div', { className: 'title-row' },
        h('h3', {}, h('button', { className: 'plain', onclick: () => showDetails(game) }, game.title)),
        starButton(game)),
      h('p', { className: 'date' }, dateLabel(game), countdown(game, today) && h('span', { className: 'soon' }, ` · ${countdown(game, today)}`)),
      h('p', { className: 'tags' }, game.platforms.map((p) => h('span', { className: 'tag' }, p)), game.kind && h('span', { className: 'tag kind' }, KINDS[game.kind] ?? game.kind)),
      h('p', { className: 'ratings' }, ratingBadges(game))));
}

function showDetails(game) {
  const dialog = $('#details');
  const related = state.news.filter((n) => n.games?.includes(game.id)).slice(0, 6);
  const facts = [
    ['Termin', [dateLabel(game), countdown(game, today)].filter(Boolean).join(' · ')],
    ['Plattformen', game.platforms.join(', ')],
    ['Genre', game.genres.join(', ')],
    ['Entwickler', game.developer],
    ['Publisher', game.publisher],
    ['Preis', game.price],
  ].filter(([, value]) => value);
  const { steam, metacritic } = game.ratings;
  const ratings = [
    steam && link(steam.url, `Steam: ${steam.percent} % positiv (${steam.count.toLocaleString('de-DE')} Rezensionen)`),
    metacritic && (metacritic.url ? link(metacritic.url, `Metacritic (PC): ${metacritic.score} von 100`) : `Metacritic (PC): ${metacritic.score} von 100`),
  ].filter(Boolean);

  dialog.replaceChildren(
    h('button', { className: 'close', 'aria-label': 'Schließen', onclick: () => dialog.close() }, '✕'),
    image(game, 'hero'),
    h('div', { className: 'detail-body' },
      h('div', { className: 'title-row' }, h('h2', {}, game.title), starButton(game)),
      game.description && h('p', {}, game.description),
      h('dl', {}, facts.map(([name, value]) => [h('dt', {}, name), h('dd', {}, value)])),
      h('h3', {}, 'Bewertungen'),
      ratings.length ? h('ul', {}, ratings.map((r) => h('li', {}, r))) : h('p', { className: 'hint' }, 'Noch keine Bewertungen in den Quellen.'),
      game.screenshots.length > 0 && h('div', { className: 'shots' }, game.screenshots.map((src) => h('img', { src, alt: '', loading: 'lazy' }))),
      h('h3', {}, 'Mehr dazu'),
      h('p', { className: 'chips' },
        game.links.map((l) => link(l.url, l.label)),
        link(`https://www.youtube.com/results?search_query=${encodeURIComponent(`${game.title} Trailer`)}`, 'Trailer suchen'),
        link(`https://opencritic.com/search?q=${encodeURIComponent(game.title)}`, 'OpenCritic')),
      related.length > 0 && [h('h3', {}, 'Meldungen'), h('ul', { className: 'related' }, related.map((n) => h('li', {}, link(n.url, n.title), h('small', {}, ` ${n.source}`))))],
      h('p', { className: 'hint' }, `Gefunden bei: ${game.sources.join(', ')}`)));
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
}

function newsItem(item) {
  return h('article', { className: 'news' },
    item.image ? h('img', { src: item.image, alt: '', loading: 'lazy', onerror: (e) => e.target.remove() }) : null,
    h('div', {},
      h('p', { className: 'meta' }, item.official && h('span', { className: 'badge official' }, 'Offiziell'), ` ${item.source}`,
        item.date && ` · ${formatDay(item.date.slice(0, 10))}`, item.lang === 'en' && ' · englisch'),
      h('h3', {}, link(item.url, item.title)),
      h('p', {}, item.summary),
      h('p', { className: 'chips' }, (item.games ?? []).map((id) => state.byId.get(id)).filter(Boolean)
        .map((game) => h('button', { className: 'chip', onclick: () => showDetails(game) }, game.title)))));
}

function visibleGames() {
  const query = $('#search').value.trim().toLowerCase();
  const platform = $('#platform').value;
  const genre = $('#genre').value;
  const sort = $('#sort').value;
  const list = state.games.filter((g) => {
    if (state.tab === 'upcoming' && isReleased(g)) return false;
    if (state.tab === 'released' && !isReleased(g)) return false;
    if (state.tab === 'mine' && !matchesInterests(g, state.profile)) return false;
    if (state.tab !== 'mine' && $('#only-mine').checked && !matchesInterests(g, state.profile)) return false;
    if (platform && !g.platforms.includes(platform)) return false;
    if (genre && !g.genres.includes(genre)) return false;
    return !query || [g.title, g.developer, g.publisher].some((f) => f?.toLowerCase().includes(query));
  });
  const byDate = (a, b) => (a.date ?? '9999').localeCompare(b.date ?? '9999') || b.popularity - a.popularity;
  if (sort === 'popular') return list.sort((a, b) => b.popularity - a.popularity || byDate(a, b));
  if (sort === 'rating') return list.sort((a, b) => score(b) - score(a) || b.popularity - a.popularity);
  // Bei „Neu erschienen“ rückwärts, bei „Für mich“ erst das Kommende, dann das Erschienene.
  const period = (g) => (sort === 'month' ? (g.date ?? '9999').slice(0, 7) : g.date ?? '9999');
  const inOrder = (a, b) => period(a).localeCompare(period(b)) || b.popularity - a.popularity;
  const newestFirst = (a, b) => period(b).localeCompare(period(a)) || b.popularity - a.popularity;
  if (state.tab === 'released') return list.sort(newestFirst);
  if (state.tab === 'mine') return list.sort((a, b) => isReleased(a) - isReleased(b) || (isReleased(a) ? newestFirst(a, b) : inOrder(a, b)));
  return list.sort(inOrder);
}

function render() {
  const isNews = state.tab === 'news';
  const isMine = state.tab === 'mine';
  document.querySelectorAll('#tabs button').forEach((b) => b.setAttribute('aria-current', String(b.dataset.tab === state.tab)));
  $('#profile').hidden = !isMine;
  for (const id of ['#platform', '#genre', '#sort']) $(id).hidden = isNews;
  $('#only-mine-label').hidden = isMine;

  let nodes;
  let total;
  if (isNews) {
    const query = $('#search').value.trim().toLowerCase();
    const list = state.news.filter((n) =>
      (!$('#only-mine').checked || newsMatches(n, state.profile, state.byId)) &&
      (!query || `${n.title} ${n.summary} ${n.source}`.toLowerCase().includes(query)));
    total = list.length;
    nodes = [h('div', { className: 'news-list' }, list.slice(0, state.limit).map(newsItem))];
  } else {
    const list = visibleGames();
    total = list.length;
    const grouped = ['month', 'date'].includes($('#sort').value);
    const groups = [];
    for (const game of list.slice(0, state.limit)) {
      const label = !grouped ? '' : isMine && isReleased(game) ? 'Schon erschienen' : groupLabel(game);
      if (groups.at(-1)?.label !== label) groups.push({ label, games: [] });
      groups.at(-1).games.push(game);
    }
    nodes = groups.map((g) => h('section', {}, g.label && h('h2', { className: 'group' }, g.label), h('div', { className: 'grid' }, g.games.map(card))));
  }

  const profile = state.profile;
  const emptyProfile = !profile.keywords.length && !profile.platforms.length && !profile.genres.length && !profile.starred.length;
  $('#summary').textContent = total
    ? `${total.toLocaleString('de-DE')} ${isNews ? 'Meldungen' : 'Spiele'}`
    : isMine && emptyProfile
      ? 'Noch leer. Trag oben ein, was dich interessiert, oder merk dir Spiele mit dem Stern.'
      : 'Nichts gefunden. Ändere Suche oder Filter.';
  $('#content').replaceChildren(...nodes);
  $('#more').hidden = total <= state.limit;
}

function updateMineCount() {
  const count = state.games.filter((g) => matchesInterests(g, state.profile)).length;
  $('#mine-count').textContent = count || '';
}

function renderProfile() {
  const { profile } = state;
  const update = () => {
    saveProfile();
    renderProfile();
    updateMineCount();
    state.limit = PAGE;
    render();
  };
  $('#keywords').replaceChildren(...profile.keywords.map((word) =>
    h('button', { className: 'chip on', 'aria-label': `${word} entfernen`, onclick: () => { profile.keywords = profile.keywords.filter((k) => k !== word); update(); } }, `${word} ✕`)));
  for (const [selector, key, values] of [['#my-platforms', 'platforms', allValues('platforms')], ['#my-genres', 'genres', allValues('genres')]]) {
    $(selector).replaceChildren(...values.map((value) => {
      const on = profile[key].includes(value);
      return h('button', {
        className: `chip${on ? ' on' : ''}`,
        'aria-pressed': String(on),
        onclick: () => { profile[key] = on ? profile[key].filter((v) => v !== value) : [...profile[key], value]; update(); },
      }, value);
    }));
  }
  $('#keyword-form').onsubmit = (event) => {
    event.preventDefault();
    const word = $('#keyword').value.trim();
    if (word && !profile.keywords.some((k) => hasWords(k, word) && hasWords(word, k))) profile.keywords.push(word);
    $('#keyword').value = '';
    update();
  };
}

/** Werte nach Häufigkeit; seltene Schreibweisen aus den Quellen fallen weg. */
function allValues(key) {
  const counts = new Map();
  for (const game of state.games) for (const value of game[key]) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts].filter(([, n]) => n >= 5).sort((a, b) => b[1] - a[1]).slice(0, 18).map(([value]) => value);
}

function fillSelect(selector, label, values) {
  $(selector).replaceChildren(h('option', { value: '' }, label), ...values.map((v) => h('option', { value: v }, v)));
}

function setTab(tab) {
  state.tab = ['upcoming', 'released', 'mine', 'news'].includes(tab) ? tab : 'upcoming';
  state.limit = PAGE;
  render();
}

async function load(name) {
  const res = await fetch(`data/${name}.json`, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
  return res.json();
}

/** Wer nach über einer Stunde zurückkehrt, bekommt den frischen Stand. */
function refreshOnReturn() {
  const loaded = Date.now();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && Date.now() - loaded > 3_600_000 && navigator.onLine) location.reload();
  });
}

async function init() {
  refreshOnReturn();
  let status;
  try {
    [state.games, state.news, status] = await Promise.all(['games', 'news', 'status'].map(load));
  } catch {
    $('#updated').textContent = 'Noch keine Daten';
    $('#summary').textContent = 'Die Daten werden gerade gesammelt. Lade die Seite in ein paar Minuten neu.';
    return;
  }
  state.byId = new Map(state.games.map((g) => [g.id, g]));
  $('#updated').textContent = `Stand: ${new Date(status.updated).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' })}`;
  const down = status.sources.filter((s) => !s.ok).map((s) => s.name);
  $('#sources').textContent = `Quellen: ${status.sources.filter((s) => s.ok).map((s) => s.name).join(', ')}.${down.length ? ` Gerade nicht erreichbar: ${down.join(', ')}.` : ''}`;

  fillSelect('#platform', 'Alle Plattformen', allValues('platforms'));
  fillSelect('#genre', 'Alle Genres', allValues('genres'));
  renderProfile();
  updateMineCount();

  $('#tabs').addEventListener('click', (e) => {
    const button = e.target.closest('button');
    if (button) location.hash = button.dataset.tab;
  });
  window.addEventListener('hashchange', () => setTab(location.hash.slice(1)));
  for (const id of ['#search', '#platform', '#genre', '#sort', '#only-mine']) {
    $(id).addEventListener('input', () => { state.limit = PAGE; render(); });
  }
  $('#more').addEventListener('click', () => { state.limit += PAGE; render(); });
  $('#details').addEventListener('click', (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); });
  setTab(location.hash.slice(1));
}

init();
