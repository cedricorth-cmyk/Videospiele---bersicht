// Reine Regeln ohne Browser-Bezug, damit sie testbar sind.
export const fold = (s) =>
  String(s ?? '').replace(/[®™©]/g, '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

const SHORT = { gta: 'grand theft auto', cod: 'call of duty' };
const ROMAN = { ii: 2, iii: 3, iv: 4, vi: 6, vii: 7, viii: 8, ix: 9 };

/** Gleicht gängige Kürzel und römische Zahlen an. */
export const canonical = (s) => fold(s).split(' ').map((word) => SHORT[word] ?? ROMAN[word] ?? word).join(' ');

/** Ganze Wörter vergleichen: „Halo“ soll nicht auf „Halloween“ passen. */
export function hasWords(text, phrase) {
  const needle = canonical(phrase);
  return Boolean(needle) && ` ${canonical(text)} `.includes(` ${needle} `);
}

export function matchesInterests(game, profile) {
  if (profile.starred.includes(game.id)) return true;
  const { keywords, platforms, genres } = profile;
  if (!keywords.length && !platforms.length && !genres.length) return false;
  if (platforms.length && !game.platforms.some((p) => platforms.includes(p))) return false;
  if (!keywords.length && !genres.length) return true;
  const fields = [game.title, game.developer, game.publisher];
  return keywords.some((k) => fields.some((f) => hasWords(f, k))) || game.genres.some((g) => genres.includes(g));
}

export function newsMatches(item, profile, gamesById) {
  if (profile.keywords.some((k) => hasWords(item.title, k) || hasWords(item.summary, k))) return true;
  return (item.games ?? []).some((id) => {
    const game = gamesById.get(id);
    return game && (profile.starred.includes(id) || profile.keywords.some((k) => hasWords(game.title, k)));
  });
}

/** Wertung von 0 bis 100 zum Sortieren; wenige Stimmen zählen weniger. */
export function score(game) {
  const { steam, metacritic } = game.ratings;
  if (metacritic) return metacritic.score;
  if (!steam) return -1;
  return (steam.percent * steam.count + 50 * 20) / (steam.count + 20);
}

export function countdown(game, today) {
  if (!game.date || game.datePrecision !== 'day') return '';
  const days = Math.round((Date.parse(game.date) - Date.parse(today)) / 86_400_000);
  if (days === 0) return 'heute';
  if (days === 1) return 'morgen';
  if (days === -1) return 'gestern';
  return days > 0 ? `in ${days} Tagen` : `vor ${-days} Tagen`;
}
