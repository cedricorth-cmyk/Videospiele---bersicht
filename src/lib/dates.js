const MONTHS = {
  jan: 1, januar: 1, january: 1, feb: 2, februar: 2, february: 2, mär: 3, märz: 3, mrz: 3, mar: 3, march: 3,
  apr: 4, april: 4, mai: 5, may: 5, jun: 6, juni: 6, june: 6, jul: 7, juli: 7, july: 7,
  aug: 8, august: 8, sep: 9, sept: 9, september: 9, okt: 10, oct: 10, oktober: 10, october: 10,
  nov: 11, november: 11, dez: 12, dec: 12, dezember: 12, december: 12,
};

const pad = (n) => String(n).padStart(2, '0');
const lastDay = (year, month) => new Date(Date.UTC(year, month, 0)).getUTCDate();
const monthOf = (word) => MONTHS[word.toLowerCase().replace(/\.$/, '')];

/**
 * Liest Terminangaben wie „14. Jan. 2027“, „January 2027“, „Q1 2027“ oder „2027“.
 * Ungenaue Termine bekommen den letzten Tag des Zeitraums, `precision` sagt, wie ungenau.
 */
export function parseDate(raw) {
  const text = String(raw ?? '').trim();
  const build = (year, month, day, precision) => ({ date: `${year}-${pad(month)}-${pad(day)}`, precision });
  let m;
  if ((m = text.match(/^(\d{4})-(\d{2})-(\d{2})/))) return build(+m[1], +m[2], +m[3], 'day');
  if ((m = text.match(/^(\d{1,2})\.?\s+(\p{L}+\.?),?\s+(\d{4})$/u)) && monthOf(m[2])) return build(+m[3], monthOf(m[2]), +m[1], 'day');
  if ((m = text.match(/^(\p{L}+\.?)\s+(\d{1,2}),?\s+(\d{4})$/u)) && monthOf(m[1])) return build(+m[3], monthOf(m[1]), +m[2], 'day');
  if ((m = text.match(/^(\p{L}+\.?)\s+(\d{4})$/u)) && monthOf(m[1])) {
    const month = monthOf(m[1]);
    return build(+m[2], month, lastDay(+m[2], month), 'month');
  }
  if ((m = text.match(/^Q([1-4])\s+(\d{4})$/i))) {
    const month = +m[1] * 3;
    return build(+m[2], month, lastDay(+m[2], month), 'quarter');
  }
  if ((m = text.match(/^([1-4])\.\s*Quartal\s+(\d{4})$/i))) {
    const month = +m[1] * 3;
    return build(+m[2], month, lastDay(+m[2], month), 'quarter');
  }
  if ((m = text.match(/^(\d{4})$/))) return build(+m[1], 12, 31, 'year');
  return { date: null, precision: 'tba' };
}
