/** What stands in for a trade's ticker until it has one. */
export const NO_TICKER = "No ticker yet";

export const hasTicker = (ticker: string | null | undefined): ticker is string => Boolean(ticker?.trim());

/** For plain-text places (titles, aria labels). On screen, use <Ticker>. */
export const tickerLabel = (ticker: string | null | undefined): string =>
  hasTicker(ticker) ? ticker : NO_TICKER;
