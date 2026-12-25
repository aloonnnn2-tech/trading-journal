import { dayKey } from "@/lib/dashboard/performance-view";

// The strip of trading days across the top of every page. A day's figure is
// the sum of the trades closed that day in the user's timezone: the same rule
// as the Dashboard's calendar (dashboard_stats, 0079), so the two always agree.

export interface TapeTrade {
  id: string;
  ticker: string | null;
  pl: number | null;
}

export interface TapeDay {
  /** YYYY-MM-DD in the user's timezone. */
  key: string;
  pl: number;
  trades: TapeTrade[];
}

export interface TapeRow {
  id: string;
  ticker: string | null;
  exit_date: string;
  dollar_pl: number | null;
}

/** Days shown: four working weeks. */
export const TAPE_DAYS = 20;
/** Calendar days to read so that TAPE_DAYS weekdays are always covered. */
export const TAPE_LOOKBACK_DAYS = 30;

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

function utcDate(key: string): Date {
  return new Date(`${key}T00:00:00Z`);
}

/** Locale-free, so the server and the browser write the same thing. */
export function dayName(key: string): { weekday: string; date: string } {
  const d = utcDate(key);
  return { weekday: WEEKDAYS[d.getUTCDay()], date: `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}` };
}

/** Newest first. Weekdays are always there; a weekend day only if something
 *  closed on it (crypto). */
export function buildTape(rows: TapeRow[], today: string, timezone: string | null): TapeDay[] {
  const byDay = new Map<string, TapeDay>();
  for (const row of rows) {
    const key = dayKey(new Date(row.exit_date), timezone);
    const day = byDay.get(key) ?? { key, pl: 0, trades: [] };
    day.pl += row.dollar_pl ?? 0;
    day.trades.push({ id: row.id, ticker: row.ticker, pl: row.dollar_pl });
    byDay.set(key, day);
  }

  const days: TapeDay[] = [];
  const cursor = utcDate(today);
  for (let i = 0; i < TAPE_LOOKBACK_DAYS && days.length < TAPE_DAYS; i++) {
    const key = cursor.toISOString().slice(0, 10);
    const weekend = cursor.getUTCDay() === 0 || cursor.getUTCDay() === 6;
    const day = byDay.get(key);
    if (day || !weekend) days.push(day ?? { key, pl: 0, trades: [] });
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }
  return days;
}
