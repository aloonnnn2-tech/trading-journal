import { SITE_URL } from "@/lib/site";
import type { EmailContent } from "./message";
import type { Segment, SendMark } from "./segment";

/**
 * The weekly tip: stop losses, exits and journaling in turn, for engaged
 * people with an account. Pure.
 *
 * Each person starts at the first tip and gets each one once, so the order
 * and the keys below must not change. To write more, add them at the end:
 * whoever has had them all carries on from there. When they run out, the
 * emails stop.
 *
 * Tips teach and never tell anyone what or when to trade; what they say about
 * stops, R and sizing is what the guides on the site say.
 */
export type TipKey = `tip-${string}`;

interface Tip {
  subject: string;
  body: string[];
  button: { label: string; path: string };
}

const TIPS: Tip[] = [
  {
    subject: "One question to ask before you set a stop",
    body: [
      "Before you pick a stop, finish this sentence: \"I'm wrong about this trade if the price goes to...\"",
      "That price is what your stop should be based on. If you can't finish the sentence, you're not ready to size the trade yet.",
    ],
    button: { label: "Four ways to place a stop", path: "/where-to-put-your-stop-loss" },
  },
  {
    subject: "Decide the exit while you're still calm",
    body: [
      "Once you're in a trade, every candle has an opinion. So write your target down before you enter, next to your stop.",
      "Then compare the two. If you aim to make twice what you risk, you only need to win one trade in three to break even, before costs.",
    ],
    button: { label: "Check your risk/reward", path: "/risk-reward-calculator" },
  },
  {
    subject: "A losing trade can be a good trade",
    body: [
      "Profit tells you how a trade ended. It doesn't tell you whether you traded it well.",
      "Take the last trade you closed and answer yes or no for each: did you follow your plan on the entry, the stop, the size and the exit? Four yeses and a small loss is a good trade.",
    ],
    button: { label: "Look at your last trade", path: "/dashboard" },
  },
  {
    subject: "Your stop decides your size, not the other way round",
    body: [
      "A common mistake is to pick the number of shares first and then squeeze the stop in to fit.",
      "Try it in this order: find the stop, measure the distance from your entry, then divide what you're willing to lose by that distance. With $100 at risk and a stop $3 away, that's 33 shares.",
    ],
    button: { label: "Work out a position size", path: "/position-size-calculator" },
  },
  {
    subject: "Want out early? Write why first",
    body: [
      "Selling before your target isn't always wrong. Doing it without a reason is what hurts.",
      "Next time you feel the urge, write one line about why before you do anything. Sometimes the line is a good reason. Sometimes it just says \"red day\", and you've learned something either way.",
    ],
    button: { label: "See a worked example", path: "/how-to-journal-a-swing-trade" },
  },
  {
    subject: "Call the same setup by the same name",
    body: [
      "\"Breakout\", \"break out\" and \"BO from base\" are one setup to you and three to your journal.",
      "Pick one short name for each setup and stick to it. It takes a minute, and it's what makes it possible to see which one works for you.",
    ],
    button: { label: "See your setups", path: "/strategies" },
  },
  {
    subject: "Is your stop just too close?",
    body: [
      "If you keep getting stopped out and then watching the price go your way, look at the distance before you blame the idea.",
      "Compare your stop with the stock's ATR, which is how much it usually moves in a day. A stop closer than one normal day can get hit by nothing at all. Many traders use 1.5 or 2 times the ATR.",
    ],
    button: { label: "How to use ATR for a stop", path: "/where-to-put-your-stop-loss" },
  },
  {
    subject: "$300 can be a worse trade than $150",
    body: [
      "Making $300 with $600 at risk is half of what you risked. Making $150 with $50 at risk is three times what you risked.",
      "That's all an R multiple is: the result divided by the risk you planned. Look at your exits that way and the good ones are easier to spot.",
    ],
    button: { label: "R multiples explained", path: "/what-is-an-r-multiple" },
  },
  {
    subject: "Ten minutes a week with your journal",
    body: [
      "One trade is mostly noise. The useful part shows up when you look at a few side by side.",
      "Once a week, ask three things: which setup made money, which one lost it, and how often did you break your own rules? Write down one answer. That's enough.",
    ],
    button: { label: "See your setups", path: "/strategies" },
  },
  {
    subject: "The most expensive way to move a stop",
    body: [
      "The price gets close to your stop, you don't want the loss, so you give it a bit more room. Now the loss you planned is bigger.",
      "Look at your closed trades and compare the ones where you moved the stop further away with the ones where you left it alone. Your own numbers are more convincing than any rule.",
    ],
    button: { label: "Open the stop-loss checklist", path: "/stop-loss-checklist" },
  },
  {
    subject: "Turn your exit into a rule",
    body: [
      "\"I'll sell when it feels right\" can't be checked afterwards. \"I sell at my target or at my stop\" can.",
      "Pick the exit you already use most and write it as one sentence you could answer yes or no to. Then you can count how often you kept it.",
    ],
    button: { label: "See example rules", path: "/trading-rules-examples" },
  },
  {
    subject: "One lesson per trade, and make it something you'll do",
    body: [
      "\"Be more patient\" is hard to act on. \"Wait for the close before I enter\" isn't.",
      "When a trade is over, write one lesson as something you'll do next time. After a few weeks, read them back. The one that keeps repeating is the one to work on.",
    ],
    button: { label: "Open your journal", path: "/dashboard" },
  },
];

export const TIP_KEYS: TipKey[] = TIPS.map((_, i): TipKey => `tip-${String(i + 1).padStart(2, "0")}`);

const DAY = 24 * 3600_000;
/** The welcome series and the first-trade reminder come first. */
export const TIPS_AFTER_MS = 7 * DAY;
/** Tuesday to Thursday (UTC): three days, so a longer list still gets through
 *  at a few emails an hour. */
const TIP_DAYS = [2, 3, 4];
/** Longer than those three days and shorter than the gap to the next ones,
 *  which makes it exactly one a week. */
const TIP_GAP_MS = 4 * DAY;

export function pickTip(
  { segment, startedAt, sends }: { segment: Segment; startedAt: string; sends: readonly SendMark[] },
  now: Date,
): TipKey | null {
  if (segment !== "engaged" || !TIP_DAYS.includes(now.getUTCDay())) return null;
  const since = (iso: string) => now.getTime() - Date.parse(iso);
  // Written so that an unreadable date sends nothing.
  if (!(since(startedAt) >= TIPS_AFTER_MS)) return null;
  const tips = sends.filter((s) => s.email_key.startsWith("tip-"));
  if (!tips.every((s) => since(s.created_at) >= TIP_GAP_MS)) return null;
  const had = new Set(tips.map((s) => s.email_key));
  return TIP_KEYS.find((k) => !had.has(k)) ?? null;
}

export function isTip(key: string): key is TipKey {
  return key.startsWith("tip-");
}

export function tipEmail(key: TipKey): EmailContent {
  const tip = TIPS[TIP_KEYS.indexOf(key)];
  if (!tip) throw new Error(`No such tip: ${key}`);
  return {
    subject: tip.subject,
    before: ["Hey,", ...tip.body],
    button: { label: tip.button.label, url: `${SITE_URL}${tip.button.path}` },
    after: ["That's this week's tip. It's general education, not financial advice."],
  };
}
