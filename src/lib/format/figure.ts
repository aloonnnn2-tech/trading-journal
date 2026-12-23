import { formatMoney, type MoneyOptions } from "./money";

// Display helpers for figures that aren't plain money: R multiples, percents,
// ratios -- and the one rule for colouring any figure. Presentation only;
// nothing here computes a statistic.

export type FigureTone = "positive" | "negative" | "neutral";

const MINUS = "−";

/**
 * `1.234` -> `+1.23R`. Decides the sign from what is rendered, as formatMoney
 * does, so a value that rounds to zero is never shown as a gain or a loss.
 */
export function formatSigned(
  value: number | null | undefined,
  { digits = 2, suffix = "", placeholder = "—", sign = "always" }: {
    digits?: number;
    suffix?: string;
    placeholder?: string;
    sign?: "always" | "negative";
  } = {},
): string {
  if (value == null || !Number.isFinite(value)) return placeholder;
  const body = Math.abs(value).toFixed(digits);
  if (!/[1-9]/.test(body)) return `${body}${suffix}`;
  return `${value < 0 ? MINUS : sign === "always" ? "+" : ""}${body}${suffix}`;
}

/** An R multiple: `+0.98R`. */
export const formatR = (value: number | null | undefined, digits = 2): string =>
  formatSigned(value, { digits, suffix: "R" });

/**
 * The colour a figure earns by its own sign, read from the text on screen so
 * the two can't disagree: `+$1.00` positive, `−0.72R` negative, `$0.00` and
 * `—` neutral. Pass text formatted with its sign.
 */
export function toneOf(text: string): FigureTone {
  if (!/[1-9]/.test(text)) return "neutral";
  if (/^\s*[-−]/.test(text)) return "negative";
  return "positive";
}

/** Tone for a money amount, neutral once it rounds to zero cents. */
export const moneyTone = (value: number | null | undefined, options?: MoneyOptions): FigureTone =>
  toneOf(formatMoney(value, options));

export const TONE_CLASS: Record<FigureTone, string> = {
  positive: "text-profit",
  negative: "text-loss",
  neutral: "",
};

/** Splits `$1,234.56` into parts, marking the decimals so they can be drawn
 *  lighter. Leaves text with no decimals alone. */
export function splitDecimals(text: string): { text: string; decimal: boolean }[] {
  return text
    .split(/((?<=\d)\.\d+)/)
    .filter(Boolean)
    .map((part) => ({ text: part, decimal: /^\.\d+$/.test(part) }));
}
