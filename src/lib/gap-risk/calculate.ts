import type { Direction } from "@/lib/position-size/calculate";

// The math behind the public gap risk calculator (/gap-risk-calculator): what
// a trade really loses when the stock opens past the stop, and how many shares
// keep that loss inside a limit. Pure and framework-free, so the page and the
// unit tests run the same code.
//
// `sign` folds long and short into one set of formulas: a long is hurt by a
// gap down, a short by a gap up. Full precision throughout; rounding is for
// display only (words.ts and the page).

export interface GapRiskInput {
  direction: Direction;
  entry: number | null;
  stop: number | null;
  /** The last close. null means the field is blank: the entry price is used. */
  priceNow: number | null;
  shares: number | null;
  account: number | null;
  /** Percentages, not fractions: 1 means 1%. */
  plannedRiskPct: number | null;
  maxGapLossPct: number | null;
  gapPct: number | null;
  /** Dollars per side. null (blank) means none. */
  commission: number | null;
}

export type GapRiskField = Exclude<keyof GapRiskInput, "direction">;
export type GapRiskErrors = Partial<Record<GapRiskField, string>>;

export interface GapOutcome {
  gapPct: number;
  /** Where the stock opens after the gap. */
  gapOpen: number;
  reachesStop: boolean;
  /** Where a stop-market order fills, or null when the gap doesn't hit the stop. */
  fillPrice: number | null;
  /** In dollars. Negative means the trade is still in profit after the gap. */
  loss: number;
  lossInR: number;
  /** A percentage of the account: 2.95 means 2.95%. */
  lossPct: number;
  overLimit: boolean;
}

export interface GapRiskResult {
  ok: true;
  plannedLoss: number;
  plannedLossPct: number;
  gap: GapOutcome;
  /** Loss beyond the plan. Negative when the gap costs less than the stop would. */
  extraVsPlan: number;
  sharesByPlan: number;
  sharesByGap: number;
  safeShares: number;
  limitedBy: "plan" | "gap";
  table: GapOutcome[];
}

export type GapRiskOutcome = { ok: false; errors: GapRiskErrors } | GapRiskResult;

export const TABLE_GAPS = [5, 10, 15, 20, 25];

export const ERRORS = {
  entry: "Enter your entry price, above 0.",
  stop: "Enter your stop price, above 0.",
  longStop: "For a long trade, your stop has to be below your entry.",
  shortStop: "For a short trade, your stop has to be above your entry.",
  priceNow: "Enter a price above 0, or leave it empty to use your entry.",
  longPriceNow: "This price is at or below your stop, so your stop would already have been hit.",
  shortPriceNow: "This price is at or above your stop, so your stop would already have been hit.",
  shares: "Enter a whole number of shares, 1 or more.",
  account: "Enter your account size, above 0.",
  plannedRisk: "Enter a risk between 0.1% and 10%.",
  maxGapLoss: "This has to be at least as big as your planned risk per trade.",
  gap: "Enter a gap between 0.5% and 80%.",
  commission: "Enter 0 or more, or leave it empty.",
} as const;

// Binary floating point puts 100 / (10.30 - 10.20) a hair under 1000 and
// some gaps a hair above the stop they land exactly on.
const EPSILON = 1e-9;

const positive = (n: number | null): n is number => n !== null && Number.isFinite(n) && n > 0;
const between = (n: number | null, min: number, max: number): n is number =>
  n !== null && Number.isFinite(n) && n >= min && n <= max;

export function calculateGapRisk(input: GapRiskInput): GapRiskOutcome {
  const { direction, entry, stop, shares, account, plannedRiskPct, maxGapLossPct, gapPct } = input;
  const long = direction === "long";
  const sign = long ? 1 : -1;
  const priceNow = input.priceNow ?? entry;
  const commission = input.commission ?? 0;

  const errors: GapRiskErrors = {};
  if (!positive(entry)) errors.entry = ERRORS.entry;
  if (!positive(stop)) errors.stop = ERRORS.stop;
  else if (positive(entry) && (entry - stop) * sign <= 0) errors.stop = long ? ERRORS.longStop : ERRORS.shortStop;
  if (input.priceNow !== null && !positive(input.priceNow)) errors.priceNow = ERRORS.priceNow;
  else if (!errors.stop && positive(input.priceNow) && (input.priceNow - stop!) * sign <= 0) {
    errors.priceNow = long ? ERRORS.longPriceNow : ERRORS.shortPriceNow;
  }
  if (!positive(shares) || !Number.isInteger(shares)) errors.shares = ERRORS.shares;
  if (!positive(account)) errors.account = ERRORS.account;
  if (!between(plannedRiskPct, 0.1, 10)) errors.plannedRiskPct = ERRORS.plannedRisk;
  if (!positive(maxGapLossPct) || (!errors.plannedRiskPct && maxGapLossPct < plannedRiskPct!)) {
    errors.maxGapLossPct = ERRORS.maxGapLoss;
  }
  if (!between(gapPct, 0.5, 80)) errors.gapPct = ERRORS.gap;
  if (!Number.isFinite(commission) || commission < 0) errors.commission = ERRORS.commission;

  if (
    Object.keys(errors).length > 0 ||
    // Already covered by `errors`; repeated so the compiler knows it too.
    !positive(entry) || !positive(stop) || !positive(priceNow) || !positive(shares) || !positive(account) ||
    plannedRiskPct === null || maxGapLossPct === null || gapPct === null
  ) {
    return { ok: false, errors };
  }

  const plannedLossPerShare = (entry - stop) * sign;
  const plannedLoss = shares * plannedLossPerShare + 2 * commission;

  const outcome = (pct: number): GapOutcome => {
    const gapOpen = priceNow * (1 - (sign * pct) / 100);
    const reachesStop = (gapOpen - stop) * sign <= EPSILON;
    const loss = shares * (entry - gapOpen) * sign + 2 * commission;
    const lossPct = (loss / account) * 100;
    return {
      gapPct: pct,
      gapOpen,
      reachesStop,
      fillPrice: reachesStop ? gapOpen : null,
      loss,
      lossInR: loss / plannedLoss,
      lossPct,
      overLimit: lossPct > maxGapLossPct + EPSILON,
    };
  };

  const gap = outcome(gapPct);
  const gapLossPerShare = Math.max((entry - gap.gapOpen) * sign, plannedLossPerShare);
  // Commission is left out of the share counts on purpose (spec).
  const sharesByPlan = Math.floor((account * plannedRiskPct) / 100 / plannedLossPerShare + EPSILON);
  const sharesByGap = Math.floor((account * maxGapLossPct) / 100 / gapLossPerShare + EPSILON);

  const gaps = TABLE_GAPS.includes(gapPct) ? TABLE_GAPS : [...TABLE_GAPS, gapPct].sort((a, b) => a - b);

  return {
    ok: true,
    plannedLoss,
    plannedLossPct: (plannedLoss / account) * 100,
    gap,
    extraVsPlan: gap.loss - plannedLoss,
    sharesByPlan,
    sharesByGap,
    safeShares: Math.min(sharesByPlan, sharesByGap),
    limitedBy: sharesByGap < sharesByPlan ? "gap" : "plan",
    table: gaps.map(outcome),
  };
}
