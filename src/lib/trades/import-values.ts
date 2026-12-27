// Reading what a spreadsheet or a broker wrote in a cell. Each returns null
// when it can't tell: a value nobody is sure of goes back to the user rather
// than into the journal.

/** "$1,234.50", "1.234,50", "(45.20)", "12 USD". */
export function readNumber(raw: string): number | null {
  let s = raw.trim().replace(/^'/, "").replace(/[−–]/g, "-");
  const bracketed = /^\((.*)\)$/.exec(s);
  if (bracketed) s = bracketed[1];
  s = s.replace(/[\s\u00a0]/g, "").replace(/[$€£¥₪]/g, "").replace(/^(-?)(?:USD|EUR|GBP|ILS)|(?:USD|EUR|GBP|ILS)$/gi, "$1").replace(/%$/, "");

  const comma = s.lastIndexOf(",");
  const dot = s.lastIndexOf(".");
  if (comma !== -1 && dot !== -1) {
    // Both: the last one is the decimal point.
    s = comma > dot ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  } else if (comma !== -1) {
    // "0,123" is a decimal: no thousands start with a zero.
    s = /^[+-]?[1-9]\d{0,2}(,\d{3})+$/.test(s) ? s.replace(/,/g, "") : s.replace(",", ".");
  } else if (/^[+-]?\d{1,3}(\.\d{3}){2,}$/.test(s)) {
    s = s.replace(/\./g, "");
  }
  if (!/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(s)) return null;
  const n = Number(s) * (bracketed ? -1 : 1);
  return Number.isFinite(n) && Math.abs(n) <= Number.MAX_SAFE_INTEGER ? n : null;
}

export function readSide(raw: string): "long" | "short" | null {
  const s = raw.trim().toLowerCase().replace(/[\s_-]+/g, " ");
  if (["long", "l", "buy", "b", "bought", "bot", "buy to open", "bto"].includes(s)) return "long";
  if (["short", "s", "sell", "sold", "sld", "sell short", "sell to open", "sto", "ss"].includes(s)) return "short";
  return null;
}

/** An empty cell, or one of the ways people write one. */
export function isBlankCell(raw: string | undefined): boolean {
  return raw === undefined || /^(|-+|—|–|n\/?a|null|none)$/i.test(raw.trim());
}

export type DateOrder = "mdy" | "dmy";

const NUMERIC = /^(\d{1,2})([/\-.])(\d{1,2})\2(\d{4}|\d{2})(?=$|[\s,T;])/;

/**
 * Whether 03/04/2026 is March or April, worked out from every date in the
 * file. "ask" when nothing settles it; null when no date depends on it.
 */
export function detectDateOrder(values: string[]): DateOrder | "ask" | null {
  let mdy = false;
  let dmy = false;
  let unclear = false;
  for (const value of values) {
    const m = NUMERIC.exec(value.trim());
    if (!m) continue;
    const [first, second] = [Number(m[1]), Number(m[3])];
    if (m[2] === "." || first > 12) dmy = true;
    else if (second > 12) mdy = true;
    else if (first !== second) unclear = true;
  }
  if (mdy !== dmy) return mdy ? "mdy" : "dmy";
  return mdy || unclear ? "ask" : null;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const month = (name: string) => MONTHS.indexOf(name.slice(0, 3).toLowerCase()) + 1;

function toDay(y: number, m: number, d: number): string | null {
  const year = y < 100 ? 2000 + y : y;
  const date = new Date(Date.UTC(year, m - 1, d));
  if (year < 1970 || year > 2100 || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  return date.toISOString().slice(0, 10);
}

/**
 * `day` is YYYY-MM-DD, what the form holds. `exact` is the full moment, kept
 * only when the cell names its time zone: a bare "10:30" could be anywhere.
 */
export function readDate(raw: string, order: DateOrder | null): { day: string; exact: string | null } | null {
  const s = raw.trim().replace(/^'/, "");
  const only = (day: string | null) => (day ? { day, exact: null } : null);

  const iso = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?=$|[\sT,;])/.exec(s);
  if (iso) {
    const day = toDay(Number(iso[1]), Number(iso[2]), Number(iso[3]));
    if (!day) return null;
    if (/\d{1,2}:\d{2}.*(Z|[+-]\d{2}(:?\d{2})?)$/.test(s)) {
      const t = new Date(s);
      // The day as stored, which is the one every page shows.
      if (!Number.isNaN(t.getTime())) return { day: t.toISOString().slice(0, 10), exact: t.toISOString() };
    }
    return only(day);
  }
  const packed = /^(\d{4})(\d{2})(\d{2})(?=$|[\s,;T])/.exec(s);
  if (packed) return only(toDay(Number(packed[1]), Number(packed[2]), Number(packed[3])));

  const numeric = NUMERIC.exec(s);
  if (numeric) {
    const [first, second, year] = [Number(numeric[1]), Number(numeric[3]), Number(numeric[4])];
    const use = numeric[2] === "." ? "dmy" : (order ?? (first === second ? "mdy" : null));
    if (!use) return null;
    return only(use === "mdy" ? toDay(year, first, second) : toDay(year, second, first));
  }
  // "Dec 1, 2026", "1 Dec 2026", "01-Dec-26", with a weekday in front or not.
  const bare = s.replace(/^[a-z]{3,9},?\s+(?=\d|[a-z]{3})/i, (w) => (month(w) ? w : ""));
  const named = /^(\d{1,2})[\s-]*([a-z]{3,9})\.?[\s,-]*(\d{4}|\d{2})(?=$|[\s,T])/i.exec(bare);
  if (named && month(named[2])) return only(toDay(Number(named[3]), month(named[2]), Number(named[1])));
  const us = /^([a-z]{3,9})\.?\s*(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})(?=$|[\s,T])/i.exec(bare);
  if (us && month(us[1])) return only(toDay(Number(us[3]), month(us[1]), Number(us[2])));
  return null;
}
