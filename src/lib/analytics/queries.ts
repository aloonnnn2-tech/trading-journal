import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { localDateParts } from "@/lib/dates/local-day";

export interface EquityPoint {
  date: string;
  dollar_pl: number;
  equity: number;
  drawdown: number;
}

export interface RMultipleBucket {
  label: string;
  count: number;
}

export interface DirectionBreakdown {
  direction: string;
  trades: number;
  wins: number;
  winRate: number | null;
  totalPL: number;
}

export interface TagBreakdown {
  tag: string;
  trades: number;
  wins: number;
  winRate: number | null;
  totalPL: number;
}

export interface MonthlyPL {
  month: string; // YYYY-MM
  totalPL: number;
}

export interface AnalyticsSummary {
  totalPL: number;
  closedCount: number;
  winRate: number | null;
  profitFactor: number | null;
  expectancy: number | null;
  avgWin: number | null;
  avgLoss: number | null;
  maxDrawdown: number;
  equityCurve: EquityPoint[];
  rMultiples: RMultipleBucket[];
  byDirection: DirectionBreakdown[];
  byTag: TagBreakdown[];
  longestWinStreak: number;
  longestLossStreak: number;
  currentStreak: { type: "win" | "loss" | null; count: number };
  byMonth: MonthlyPL[];
  bestMonth: MonthlyPL | null;
  worstMonth: MonthlyPL | null;
  avgHoldingDays: number | null;
  largestWinner: number | null;
  largestLoser: number | null;
  avgPositionSize: number | null;
}

/**
 * Optional window to compute a summary over, as UTC instants.
 *
 * Added for the AI period reviews (src/lib/ai-reviews/period-context.ts),
 * which need exactly these figures for one week or month and again for the
 * period before it. Reusing this function rather than growing a second
 * aggregator is the point: profit factor, expectancy, drawdown and the streak
 * rules are subtle enough that a parallel copy would drift, and a period
 * review quoting different numbers from the Analytics page for the same
 * trades would be worse than having no period review.
 *
 * Omitted -- as the Analytics page omits it -- the behaviour is exactly as
 * before: every closed trade, all history.
 */
export interface AnalyticsRange {
  /** Inclusive lower bound. */
  startIso: string;
  /** EXCLUSIVE upper bound. */
  endIso: string;
}

const R_BUCKET_EDGES = [-3, -2, -1, 0, 1, 2, 3];

function bucketLabel(r: number): string {
  const last = R_BUCKET_EDGES.length - 1;
  for (let i = 0; i < last; i++) {
    const lo = R_BUCKET_EDGES[i];
    const hi = R_BUCKET_EDGES[i + 1];
    // The top interval closes on its upper edge. Half-open all the way
    // through put exactly 3R into the "> 3" bucket -- the one label that
    // says something untrue about the trade sitting in it.
    if (r >= lo && (i === last - 1 ? r <= hi : r < hi)) return `${lo} to ${hi}`;
  }
  return r < R_BUCKET_EDGES[0] ? `< ${R_BUCKET_EDGES[0]}` : `> ${R_BUCKET_EDGES[last]}`;
}

// Single pass over every closed trade -- cheap enough at the scale this
// app targets (a user's own trade history, not multi-tenant aggregates)
// and keeps the equity curve, drawdown, and R-distribution consistent
// with each other since they all derive from the same fetched rows.
export async function getAnalyticsSummary(
  supabase: SupabaseClient,
  timezone: string | null,
  range?: AnalyticsRange,
): Promise<AnalyticsSummary> {
  // fetchAllRows: this feeds every analytics figure and PostgREST silently
  // caps an unpaged select at 1,000 rows -- past that, the equity curve and
  // win rate would quietly compute over a truncated history. The id
  // tiebreaker keeps page boundaries deterministic when several trades
  // share an exit_date.
  const data = await fetchAllRows<Record<string, unknown>>((from, to) => {
    let query = supabase
      .from("trades")
      .select(
        "entry_date, exit_date, dollar_pl, r_multiple, direction, result, position_size, trade_strategies(strategies(name))",
      )
      .eq("status", "closed")
      .not("exit_date", "is", null)
      // Investment-mode trades don't carry entry/exit-price P&L data (their
      // cost basis lives in mode-specific custom fields instead), so
      // dollar_pl is always null for them -- previously counted here as an
      // automatic non-win, inflating win-rate/direction/streak denominators
      // without ever being able to win. Excluded rather than given a real
      // P&L view, since that's a feature (investment-mode analytics), not
      // an audit fix.
      .neq("mode", "investment");

    // Half-open [start, end): the AI period reviews resolve a local calendar
    // range to UTC instants, and a local day's last millisecond has no exact
    // representation to compare `lte` against. An exclusive upper bound is
    // the only form that puts every trade in exactly one period -- with
    // `lte` a trade closed at the boundary would appear in two consecutive
    // reviews, and the period-over-period comparison would double-count it.
    if (range) query = query.gte("exit_date", range.startIso).lt("exit_date", range.endIso);

    return query
      .order("exit_date", { ascending: true })
      .order("id", { ascending: true })
      .range(from, to);
  });

  const rows = data as unknown as {
    entry_date: string | null;
    exit_date: string;
    dollar_pl: number | null;
    r_multiple: number | null;
    direction: string | null;
    result: string;
    position_size: number | null;
    // Supabase's untyped client always types a nested embed as an array
    // regardless of the FK's actual to-one cardinality.
    trade_strategies: { strategies: { name: string }[] }[];
  }[];

  let totalPL = 0;
  let wins = 0;
  // Trades with a P/L. One without isn't a loss, so the win rate leaves it out,
  // as Insights does (lib/segments/engine.ts).
  let decided = 0;
  let losses = 0;
  let grossWin = 0;
  let grossLoss = 0;
  let rSum = 0;
  let rCount = 0;

  let equity = 0;
  let peak = 0;
  let maxDrawdown = 0;
  const equityCurve: EquityPoint[] = [];

  const rBuckets = new Map<string, number>();
  const byDirectionMap = new Map<string, { trades: number; decided: number; wins: number; totalPL: number }>();
  const byTagMap = new Map<string, { trades: number; decided: number; wins: number; totalPL: number }>();
  const byMonthMap = new Map<string, number>();

  let currentStreakType: "win" | "loss" | null = null;
  let currentStreakCount = 0;
  let longestWinStreak = 0;
  let longestLossStreak = 0;

  let holdingDaysSum = 0;
  let holdingDaysCount = 0;
  let largestWinner: number | null = null;
  let largestLoser: number | null = null;
  let positionSizeSum = 0;
  let positionSizeCount = 0;

  for (const row of rows) {
    const pl = row.dollar_pl ?? 0;
    const hasPL = row.dollar_pl != null;
    if (hasPL) decided += 1;
    totalPL += pl;
    if (pl > 0) {
      wins += 1;
      grossWin += pl;
      largestWinner = largestWinner === null ? pl : Math.max(largestWinner, pl);
    } else if (pl < 0) {
      losses += 1;
      grossLoss += Math.abs(pl);
      largestLoser = largestLoser === null ? pl : Math.min(largestLoser, pl);
    }

    // Streaks only count decisive wins/losses -- a break-even trade
    // neither extends nor resets the current streak.
    if (pl > 0 || pl < 0) {
      const type = pl > 0 ? "win" : "loss";
      currentStreakCount = currentStreakType === type ? currentStreakCount + 1 : 1;
      currentStreakType = type;
      if (type === "win") longestWinStreak = Math.max(longestWinStreak, currentStreakCount);
      else longestLossStreak = Math.max(longestLossStreak, currentStreakCount);
    }

    if (row.entry_date) {
      const days = (new Date(row.exit_date).getTime() - new Date(row.entry_date).getTime()) / 86_400_000;
      if (days >= 0) {
        holdingDaysSum += days;
        holdingDaysCount += 1;
      }
    }

    if (row.position_size != null) {
      positionSizeSum += row.position_size;
      positionSizeCount += 1;
    }

    // Bucket by the trader's own local calendar month, not UTC's -- the
    // same fix applied to the dashboard's "Today's P/L" and monthly
    // calendar (see local-day.ts), which this page never got. Slicing the
    // raw ISO string gave the UTC month; a trade closed late at night near
    // a month boundary could land in next month's bucket here while the
    // dashboard correctly placed it in the current one.
    const { year: localYear, month: localMonthIdx } = localDateParts(new Date(row.exit_date), timezone);
    const month = `${localYear}-${String(localMonthIdx + 1).padStart(2, "0")}`;
    byMonthMap.set(month, (byMonthMap.get(month) ?? 0) + pl);

    if (row.r_multiple != null) {
      rSum += row.r_multiple;
      rCount += 1;
      const label = bucketLabel(row.r_multiple);
      rBuckets.set(label, (rBuckets.get(label) ?? 0) + 1);
    }

    equity += pl;
    peak = Math.max(peak, equity);
    const drawdown = equity - peak;
    maxDrawdown = Math.min(maxDrawdown, drawdown);
    equityCurve.push({ date: row.exit_date, dollar_pl: pl, equity, drawdown });

    const direction = row.direction ?? "unknown";
    const bucket = byDirectionMap.get(direction) ?? { trades: 0, decided: 0, wins: 0, totalPL: 0 };
    bucket.trades += 1;
    if (hasPL) bucket.decided += 1;
    if (pl > 0) bucket.wins += 1;
    bucket.totalPL += pl;
    byDirectionMap.set(direction, bucket);

    // A trade can use multiple strategies at once, so it's attributed to
    // every strategy bucket it has rather than just one -- unlike
    // direction, this isn't a partition of trades.
    const tags = row.trade_strategies
      .flatMap((link) => link.strategies)
      .map((s) => s?.name)
      .filter((name): name is string => typeof name === "string" && name.trim() !== "");
    for (const tag of tags.length > 0 ? tags : ["Untagged"]) {
      const tagBucket = byTagMap.get(tag) ?? { trades: 0, decided: 0, wins: 0, totalPL: 0 };
      tagBucket.trades += 1;
      if (hasPL) tagBucket.decided += 1;
      if (pl > 0) tagBucket.wins += 1;
      tagBucket.totalPL += pl;
      byTagMap.set(tag, tagBucket);
    }
  }

  const closedCount = rows.length;
  const byDirection: DirectionBreakdown[] = Array.from(byDirectionMap.entries()).map(
    ([direction, stats]) => ({
      direction,
      trades: stats.trades,
      wins: stats.wins,
      winRate: stats.decided > 0 ? stats.wins / stats.decided : null,
      totalPL: stats.totalPL,
    }),
  );

  const byTag: TagBreakdown[] = Array.from(byTagMap.entries())
    .map(([tag, stats]) => ({
      tag,
      trades: stats.trades,
      wins: stats.wins,
      winRate: stats.decided > 0 ? stats.wins / stats.decided : null,
      totalPL: stats.totalPL,
    }))
    .sort((a, b) => b.trades - a.trades);

  const rMultiples: RMultipleBucket[] = R_BUCKET_EDGES.slice(0, -1)
    .map((lo, i) => `${lo} to ${R_BUCKET_EDGES[i + 1]}`)
    .map((label) => ({ label, count: rBuckets.get(label) ?? 0 }));
  const belowMin = rBuckets.get(`< ${R_BUCKET_EDGES[0]}`);
  const aboveMax = rBuckets.get(`> ${R_BUCKET_EDGES[R_BUCKET_EDGES.length - 1]}`);
  if (belowMin) rMultiples.unshift({ label: `< ${R_BUCKET_EDGES[0]}`, count: belowMin });
  if (aboveMax) rMultiples.push({ label: `> ${R_BUCKET_EDGES[R_BUCKET_EDGES.length - 1]}`, count: aboveMax });

  const byMonth: MonthlyPL[] = Array.from(byMonthMap.entries())
    .map(([month, total]) => ({ month, totalPL: total }))
    .sort((a, b) => a.month.localeCompare(b.month));
  const bestMonth = byMonth.length > 0 ? byMonth.reduce((a, b) => (b.totalPL > a.totalPL ? b : a)) : null;
  const worstMonth = byMonth.length > 0 ? byMonth.reduce((a, b) => (b.totalPL < a.totalPL ? b : a)) : null;

  return {
    totalPL,
    closedCount,
    winRate: decided > 0 ? wins / decided : null,
    profitFactor: grossLoss > 0 ? grossWin / grossLoss : null,
    expectancy: rCount > 0 ? rSum / rCount : null,
    avgWin: wins > 0 ? grossWin / wins : null,
    avgLoss: losses > 0 ? grossLoss / losses : null,
    maxDrawdown,
    equityCurve,
    rMultiples,
    byDirection,
    byTag,
    longestWinStreak,
    longestLossStreak,
    currentStreak: { type: currentStreakType, count: currentStreakCount },
    byMonth,
    bestMonth,
    worstMonth,
    avgHoldingDays: holdingDaysCount > 0 ? holdingDaysSum / holdingDaysCount : null,
    largestWinner,
    largestLoser,
    avgPositionSize: positionSizeCount > 0 ? positionSizeSum / positionSizeCount : null,
  };
}
