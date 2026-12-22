// Die Quellen benennen Genres sehr verschieden. Hier werden sie auf eine kurze Liste gebracht;
// was nicht passt (etwa „Early Access“ oder „Kostenlos spielbar“), fällt weg.
const RULES = [
  ['Rollenspiel', /rollenspiel|\brpg\b|mmorpg|soulslike|dungeon crawl|monster tamer/],
  ['MMO', /mmo|massively/],
  ['Shooter', /shooter|shoot.? ?.?em up|bullet|run and gun|first-person/],
  ['Jump ’n’ Run', /jump|platformer|metroidvania/],
  ['Rennspiele', /renn|racing/],
  ['Sport', /sport|fitness|pinball/],
  ['Kampf', /kampf|fighting|brawler|hack and slash|platform fighter|battle royale/],
  ['Horror', /horror/],
  ['Survival', /survival(?! horror)/],
  ['Roguelike', /rog?u.?.?li[kt]e|rougelike|rouglike/],
  ['Strategie', /strateg|\brt[st]\b|\b4x\b|tower defense|moba|tbs|auto battler|city builder|deck ?building|deckbuilder|dccg|brettspiel|tabletop/],
  ['Simulation', /simulation|\bsim\b|\bcms\b|farming|cooking|sandbox/],
  ['Puzzle', /puzzle|hidden object|tile matching|denk/],
  ['Abenteuer', /abenteuer|adventure|interactive film|narrative/],
  ['Visual Novel', /visual novel|otome|dating/],
  ['Party & Musik', /party|rhythm|music|musik/],
  ['Arcade', /arcade/],
  ['Gelegenheitsspiele', /gelegenheit|casual|cozy/],
  ['Action', /action/],
  ['Indie', /indie/],
];

export function normalizeGenres(genres) {
  const found = new Set();
  for (const raw of genres) {
    const name = String(raw).toLowerCase();
    for (const [genre, pattern] of RULES) if (pattern.test(name)) found.add(genre);
  }
  return [...found];
}
