import { Pane } from "@/components/ui/Pane";
import { formatR as r, formatSigned } from "@/lib/format/figure";
import Link from "next/link";
import { captureRatio } from "@/lib/excursions/calculate";
import type { ExcursionRow } from "@/lib/excursions/queries";
import { formatFeedPrice, formatTypedPrice, priceDigits } from "@/lib/format/price";
import { Num } from "@/components/ui/Num";

// MAE / MFE and exit efficiency for one trade.
//
// A server component: every figure is either stored or a pure function of
// stored values, so there is nothing to fetch or hold state for.

const STATUS_EXPLANATIONS: Record<string, string> = {
  same_day: "This trade opened and closed on the same day. The only price history available is daily bars, and one bar can't separate what happened while you held from what happened before you entered.",
  no_data: "No daily price history came back for this symbol over the period.",
  no_prices: "An entry or exit price isn't recorded on this trade.",
  no_direction: "Long or short isn't recorded, so there's no way to say which way was in your favour.",
  coarse_data: "The price provider returned bars coarser than daily, which can't measure a hold this short.",
};

const pct = (value: number | null) => formatSigned(value, { suffix: "%" });

function Figure({
  label,
  price,
  detail,
}: {
  label: string;
  price: string;
  detail: string;
}) {
  return (
    <div>
      <p className="text-xs text-zinc-500">{label}</p>
      <p className="mt-0.5 text-sm text-zinc-900 dark:text-zinc-100"><Num>{price}</Num></p>
      <p className="text-[11px] text-zinc-500"><Num>{detail}</Num></p>
    </div>
  );
}

export function TradeExcursionPanel({
  excursion,
  trade,
  isPaid,
}: {
  /** Null when this trade has never been measured. */
  excursion: ExcursionRow | null;
  trade: { ticker: string | null; entry_price: number | null; exit_price: number | null; direction: string | null };
  isPaid: boolean;
}) {
  if (!isPaid) return null;

  if (!excursion) {
    return (
      <Pane title="Excursion">
        <p className="text-sm text-zinc-500">
          Not measured yet. Run <strong>Calculate</strong> in the MAE/MFE panel on{" "}
          <Link href="/analytics" className="text-primary hover:underline">
            Analytics
          </Link>{" "}
          to measure every closed trade at once.
        </p>
      </Pane>
    );
  }

  if (excursion.status !== "ok") {
    return (
      <Pane title="Excursion">
        {/* Always a reason, never a bare "no data". */}
        <p className="text-sm text-zinc-500">
          {STATUS_EXPLANATIONS[excursion.status] ?? "This trade couldn't be measured."}
        </p>
      </Pane>
    );
  }

  // Recomputed here rather than stored: it is a pure function of two stored
  // numbers, and captureRatio is the single definition shared with the
  // aggregates on the Analytics page.
  const realised =
    trade.entry_price != null && trade.exit_price != null && trade.direction
      ? trade.direction === "short"
        ? trade.entry_price - trade.exit_price
        : trade.exit_price - trade.entry_price
      : null;
  const mfeMove =
    excursion.mfe_price != null && trade.entry_price != null
      ? trade.direction === "short"
        ? trade.entry_price - excursion.mfe_price
        : excursion.mfe_price - trade.entry_price
      : null;
  const capture = realised === null ? null : captureRatio(realised, mfeMove);

  return (
    <Pane title="Excursion">

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Figure
          label="Worst against you"
          price={formatFeedPrice(excursion.mae_price, trade.ticker)}
          detail={`${pct(excursion.mae_percent)} · ${r(excursion.mae_r)}`}
        />
        <Figure
          label="Best in your favour"
          price={formatFeedPrice(excursion.mfe_price, trade.ticker)}
          detail={`${pct(excursion.mfe_percent)} · ${r(excursion.mfe_r)}`}
        />
        <Figure
          label="You exited at"
          price={formatTypedPrice(trade.exit_price, trade.ticker)}
          detail={realised === null ? "—" : `${formatSigned(realised, { digits: priceDigits(trade.ticker, trade.exit_price ?? 1) })} move`}
        />
        <Figure
          label="Captured"
          price={capture === null ? "—" : formatSigned(capture * 100, { digits: 0, suffix: "%", sign: "negative" })}
          detail={capture === null ? "never moved in your favour" : "of the favourable move"}
        />
      </div>

      <p className="text-xs text-zinc-500">
        Measured from {excursion.candles_used} daily bar{excursion.candles_used === 1 ? "" : "s"} of{" "}
        <span className=""><Num>{excursion.symbol}</Num></span>.
        {excursion.includes_partial_days && (
          <>
            {" "}
            The entry and exit days are counted whole, so part of this range may have happened
            before you entered or after you exited. Treat it as an outer bound, not an exact
            figure.
          </>
        )}
      </p>
    </Pane>
  );
}
