import type { PerformancePoint } from "@/lib/dashboard/queries";
import { localDateParts } from "@/lib/dates/local-day";

// What the Dashboard's performance chart draws, worked out from the closed
// trades the page already loads: one entry per day with a closed trade, and a
// running total that starts from zero at the beginning of the chosen period.

export interface PerformanceDay {
  /** YYYY-MM-DD in the user's timezone; START_KEY for the zero it starts from. */
  key: string;
  /** What that day's closed trades made or lost. */
  pl: number;
  /** Running total since the start of the period. */
  total: number;
  trades: number;
}

export type PerformanceRange = "30d" | "90d" | "all";

export const START_KEY = "start";

const DAYS_BACK: Record<Exclude<PerformanceRange, "all">, number> = { "30d": 30, "90d": 90 };

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

// Locale-free, so the server and the browser print the same text.
export function dayLabel(key: string): string {
  if (key === START_KEY) return "";
  const [, month, day] = key.split("-").map(Number);
  return `${MONTHS[month - 1]} ${day}`;
}

export function dayKey(instant: Date, timezone: string | null): string {
  const { year, month, day } = localDateParts(instant, timezone);
  return new Date(Date.UTC(year, month, day)).toISOString().slice(0, 10);
}

/** First day inside the last 30/90 days, today included. */
function firstDay(range: Exclude<PerformanceRange, "all">, today: string): string {
  const date = new Date(`${today}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - (DAYS_BACK[range] - 1));
  return date.toISOString().slice(0, 10);
}

export function groupByDay(points: PerformancePoint[], timezone: string | null): PerformanceDay[] {
  const days = new Map<string, { pl: number; trades: number }>();
  for (const point of points) {
    const key = dayKey(new Date(point.date), timezone);
    const day = days.get(key) ?? { pl: 0, trades: 0 };
    days.set(key, { pl: day.pl + point.dollar_pl, trades: day.trades + 1 });
  }
  return withTotals([...days].sort(([a], [b]) => a.localeCompare(b)).map(([key, day]) => ({ key, ...day })));
}

function withTotals(days: Omit<PerformanceDay, "total">[]): PerformanceDay[] {
  let total = 0;
  return days.map((day) => {
    total += day.pl;
    return { key: day.key, pl: day.pl, trades: day.trades, total };
  });
}

/**
 * The periods worth offering. A shorter one is left out when it would show the
 * same thing as "all", or when the page only loaded the newest trades
 * (`capped`) and those don't reach back that far: its total would be wrong.
 */
export function availableRanges(days: PerformanceDay[], today: string, capped: boolean): PerformanceRange[] {
  const shorter = (["30d", "90d"] as const).filter((range) => {
    const from = firstDay(range, today);
    const inside = days.filter((day) => day.key >= from).length;
    if (inside === 0 || inside === days.length) return false;
    // The oldest loaded day may itself be cut short, so it must fall outside.
    return !capped || days[0].key < from;
  });
  return [...shorter, "all"];
}

/**
 * A money axis that hugs the data: it always includes zero, runs a touch past
 * the extremes, and marks only round amounts. Recharts' own "nice" axis can
 * leave a third of a small plot empty under a total that barely dips below zero.
 */
export function moneyAxis(values: number[], maxSteps: number): { domain: [number, number]; ticks: number[] } {
  const low = Math.min(0, ...values);
  const high = Math.max(0, ...values);
  const span = high - low || 1;
  const power = 10 ** Math.floor(Math.log10(span / maxSteps));
  const step = [1, 2, 5, 10].map((n) => n * power).find((s) => span / s <= maxSteps) ?? 10 * power;
  const ticks: number[] = [];
  for (let i = Math.ceil(low / step); i * step <= high; i++) ticks.push(i * step || 0); // "|| 0": never -0
  return { domain: [low < 0 ? low - span * 0.04 : 0, high > 0 ? high + span * 0.04 : 0], ticks };
}

/** The days of one period, led by the zero the running total starts from. */
export function daysInRange(days: PerformanceDay[], range: PerformanceRange, today: string): PerformanceDay[] {
  const kept = range === "all" ? days : days.filter((day) => day.key >= firstDay(range, today));
  return [{ key: START_KEY, pl: 0, total: 0, trades: 0 }, ...withTotals(kept)];
}
