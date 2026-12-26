import { findInstrument, pricedInUsd } from "@/lib/trades/lots";
import { formatPrice } from "@/lib/trades/panel";

// Prices, as opposed to amounts of money (./money.ts). Two decimals suit a
// share; a currency pair moves in the fourth and fifth, where 1.08455 and
// 1.08995 would both have read as "1.08" or "1.09".

/** Decimals worth showing for a price the app worked out. */
export function priceDigits(ticker: string | null | undefined, price: number): number {
  const found = findInstrument(ticker);
  if (found?.kind === "forex") return found.quote === "JPY" || found.quote === "HUF" ? 3 : 5;
  return Math.abs(price) < 1 ? 6 : 2;
}

/** A price the app worked out or was given by a data feed: "82.50", "1.08512". */
export function formatWorkedOutPrice(value: number | null | undefined, ticker: string | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "—";
  return formatPrice(Number(value.toFixed(priceDigits(ticker, value))));
}

const symbol = (ticker: string | null | undefined) => (pricedInUsd(ticker) ? "$" : "");

/** A price as typed, with a dollar sign when it is in dollars: "$1.08455", "150.25". */
export function formatTypedPrice(value: number | null | undefined, ticker: string | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "—";
  return `${symbol(ticker)}${formatPrice(value)}`;
}

/** The same for a price worked out or from a feed. */
export function formatFeedPrice(value: number | null | undefined, ticker: string | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "—";
  return `${symbol(ticker)}${formatWorkedOutPrice(value, ticker)}`;
}
