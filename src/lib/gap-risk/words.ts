import type { Direction } from "@/lib/position-size/calculate";
import { formatMoney } from "@/lib/format/money";
import type { GapRiskResult } from "./calculate";

// The gap risk calculator's answers as plain sentences. Kept apart from the
// math, and tested, because each case (stop hit, stop not hit, still in
// profit) needs its own true sentence.

/** Two decimals, rounded from cents-clean numbers: 2.9499999 reads 2.95. */
export const twoDecimals = (n: number) => (Math.round(n * 100 + Math.sign(n) * 1e-6) / 100).toFixed(2);

/** "2.95R" */
export const formatR = (r: number) => `${twoDecimals(r)}R`;
/** "10%", "2.95%", "0.5%": no trailing zeros. */
export const formatPct = (pct: number) => `${Number(twoDecimals(pct)).toLocaleString("en-US")}%`;
/** A price in a sentence: "$48", "$44.10". */
export const formatPrice = (n: number) => formatMoney(n).replace(/\.00$/, "");

/** "about $738". Rounded to cents first, so 737.4999999 (really 737.50) reads
 *  738. Under $100 the cents stay: "about $7" for $7.40 is too rough. */
export function formatAbout(n: number): string {
  const cents = Math.round(Math.abs(n) * 100 + 1e-6) / 100;
  return cents >= 100 ? formatPrice(Math.round(cents)) : formatPrice(cents);
}

const shares = (n: number) => `${n.toLocaleString("en-US")} ${n === 1 ? "share" : "shares"}`;

export function gapHeadline(
  r: GapRiskResult,
  trade: { direction: Direction; stop: number; priceNow: number },
): string {
  const { gap } = r;
  const long = trade.direction === "long";
  const pct = formatPct(gap.gapPct);
  const from = formatPrice(trade.priceNow);
  const open = formatPrice(gap.gapOpen);
  const stop = formatPrice(trade.stop);

  if (gap.reachesStop) {
    const start = `If the stock gaps ${long ? "down" : "up"} ${pct} from ${from}, it opens near ${open}.`;
    if (r.extraVsPlan < 0.005) {
      return `${start} That is right at your stop, so you'd lose about the ${formatAbout(r.plannedLoss)} you planned.`;
    }
    return `${start} Your stop at ${stop} won't save you: you'd lose about ${formatAbout(gap.loss)}, which is ${formatR(gap.lossInR)} and ${formatPct(gap.lossPct)} of your account, instead of the ${formatAbout(r.plannedLoss)} you planned.`;
  }

  const start = `A ${pct} gap from ${from} opens near ${open}, ${long ? "above" : "below"} your ${stop} stop, so the stop isn't hit by the gap alone.`;
  if (gap.loss <= -0.005) return `${start} Even after the gap you'd still be up about ${formatAbout(gap.loss)}.`;
  if (gap.loss < 0.005) return `${start} At that price you'd be about even.`;
  return `${start} At that price you'd be down about ${formatAbout(gap.loss)}.`;
}

export function safeSizeSentence(r: GapRiskResult, limits: { plannedRiskPct: number; maxGapLossPct: number }): string {
  const gap = formatPct(r.gap.gapPct);
  const max = formatPct(limits.maxGapLossPct);
  const plan = formatPct(limits.plannedRiskPct);
  if (r.safeShares === 0) {
    return `Not even 1 share fits inside your limits for this trade: ${plan} normal risk, and ${max} on a ${gap} gap.`;
  }
  return `To keep a ${gap} gap under ${max} of your account, hold at most ${shares(r.sharesByGap)}. Your normal ${plan} risk allows ${r.sharesByPlan.toLocaleString("en-US")}, so ${r.safeShares.toLocaleString("en-US")} is your limit.`;
}
