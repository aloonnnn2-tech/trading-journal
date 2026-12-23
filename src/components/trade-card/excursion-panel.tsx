import { formatR as r, formatSigned } from "@/lib/format/figure";
import Link from "next/link";
import { Card } from "@/components/ui/Card";
import { captureRatio } from "@/lib/excursions/calculate";
import type { ExcursionRow } from "@/lib/excursions/queries";
import { formatMoney } from "@/lib/format/money";
import { PanelTitle } from "@/components/ui/PanelTitle";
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
  trade: { entry_price: number | null; exit_price: number | null; direction: string | null };
  isPaid: boolean;
}) {
  if (!isPaid) return null;

  const heading = (
    <PanelTitle>
      Excursion
    </PanelTitle>
  );

  if (!excursion) {
    return (
      <Card className="flex flex-col gap-2">
        {heading}
        <p className="text-sm text-zinc-500">
          Not measured yet. Run <strong>Calculate</strong> in the MAE/MFE panel on{" "}
          <Link href="/analytics" className="text-primary hover:underline">
            Analytics
          </Link>{" "}
          to measure every closed trade at once.
        </p>
      </Card>
    );
  }

  if (excursion.status !== "ok") {
    return (
      <Card className="flex flex-col gap-2">
        {heading}
        {/* Always a reason, never a bare "no data". */}
        <p className="text-sm text-zinc-500">
          {STATUS_EXPLANATIONS[excursion.status] ?? "This trade couldn't be measured."}
        </p>
      </Card>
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
    <Card className="flex flex-col gap-3">
      {heading}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Figure
          label="Worst against you"
          price={formatMoney(excursion.mae_price)}
          detail={`${pct(excursion.mae_percent)} · ${r(excursion.mae_r)}`}
        />
        <Figure
          label="Best in your favour"
          price={formatMoney(excursion.mfe_price)}
          detail={`${pct(excursion.mfe_percent)} · ${r(excursion.mfe_r)}`}
        />
        <Figure
          label="You exited at"
          price={formatMoney(trade.exit_price)}
          detail={realised === null ? "—" : `${formatSigned(realised)} move`}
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
    </Card>
  );
}
