import { quoteToUsd } from "./lots";
import { readPartialExits, salePl } from "./partial-exits";
import type { TradeCoreFields } from "./types";

export interface DerivedFields {
  dollar_pl: number | null;
  percent_return: number | null;
  r_multiple: number | null;
  risk_reward_ratio: number | null;
}

// Pure function: never returns NaN/Infinity, only a number or null when a
// value isn't computable yet (e.g. trade still open, no exit price).
//
// dollar_pl is NET of commission, not gross. That's deliberate and is what
// keeps the rest of the app correct for free: every aggregate in this
// codebase (dashboard, analytics, insights, ask, strategy/emotion
// breakdowns, the account-cash balance, and the dashboard_stats RPC) sums
// or thresholds this one column, so storing the number that actually hit
// the account means none of them need to know commissions exist. It also
// makes `dollar_pl > 0` -- which is how every win-rate in the app is
// defined -- mean "actually made money", rather than "made money before
// the broker took its cut".
// Holds the "never NaN/Infinity" contract above, which the arithmetic here
// could otherwise break: multiplying two *finite* user-supplied numbers can
// still overflow to Infinity, and Infinity then propagates as NaN through the
// division below. Neither survives the trip to the database -- JSON.stringify
// turns both into null -- so an import carrying absurd magnitudes stored a
// silently empty P/L on a row it reported as imported successfully, and
// resultForClosedTrade filed it as break-even. Collapsing to null here makes
// that outcome explicit instead of accidental.
function finite(value: number | null): number | null {
  return value != null && Number.isFinite(value) ? value : null;
}

export function computeDerivedFields(trade: TradeCoreFields): DerivedFields {
  const { entry_price, exit_price, stop_loss, take_profit, shares, risk_amount, direction, commission } =
    trade;
  const sign = direction === "short" ? -1 : 1;
  const fees = commission != null && Number.isFinite(Number(commission)) ? Number(commission) : 0;

  // Partial sells (0079): each sale's profit, plus the rest at the exit
  // price. 100 bought at 50, 40 sold at 60 (+400), the other 60 at 55
  // (+300): +700. With no sales this is exactly the old formula.
  const sales = readPartialExits(trade.partial_exits);
  // A trade sized in lots may be priced in yen or pounds: each price's move is
  // turned into dollars at that price. Null (no dollar in the pair): no P/L.
  // Every other trade is taken as priced in dollars, as always.
  const usd = (price: number) => (trade.lots != null ? quoteToUsd(trade.ticker, price) : 1);
  let dollar_pl: number | null = null;
  const exitRate = exit_price != null ? usd(exit_price) : null;
  if (entry_price != null && exit_price != null && shares != null && exitRate != null) {
    const sold = sales.reduce((sum, s) => sum + s.shares, 0);
    const realized = sales.reduce((sum, s) => sum + salePl(s, entry_price, direction) * (usd(s.price) ?? 0), 0);
    const remaining = shares < 0 ? shares + sold : shares - sold;
    dollar_pl = realized + (exit_price - entry_price) * remaining * sign * exitRate - fees;
  }

  // Cost basis is a magnitude. A negative share count is not a valid way to
  // express a short -- that is what `direction` is for -- but nothing rejects
  // one, and dividing by a signed basis made the very same trade report a
  // dollar *loss* and a positive percentage *return* at the same time.
  const basis =
    entry_price != null && shares != null ? Math.abs(entry_price * shares) * (usd(entry_price) ?? 0) : 0;

  let percent_return: number | null = null;
  if (dollar_pl != null && basis !== 0) {
    percent_return = (dollar_pl / basis) * 100;
  }

  let r_multiple: number | null = null;
  if (dollar_pl != null && risk_amount != null && risk_amount !== 0) {
    r_multiple = dollar_pl / risk_amount;
  }

  // Deliberately gross: this is the *planned* ratio between the price levels
  // the user chose, which is what makes it comparable across trades of
  // different sizes. Netting fees into it would make the same setup score
  // differently on 1 share vs 1000. The commission-aware counterpart is the
  // break-even price (see lib/commissions/calculate.ts), shown next to it.
  let risk_reward_ratio: number | null = null;
  if (entry_price != null && stop_loss != null && take_profit != null) {
    const reward = Math.abs(take_profit - entry_price);
    const risk = Math.abs(entry_price - stop_loss);
    if (risk !== 0) {
      risk_reward_ratio = reward / risk;
    }
  }

  return {
    dollar_pl: finite(dollar_pl),
    percent_return: finite(percent_return),
    r_multiple: finite(r_multiple),
    risk_reward_ratio: finite(risk_reward_ratio),
  };
}
