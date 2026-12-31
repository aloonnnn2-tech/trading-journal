import { ProductShotFrame } from "@/components/landing/ProductShotFrame";
import { SectionHeadline } from "@/components/landing/v2/SectionHeadline";

// What's included: four rows, each a real screenshot of the app with one
// sentence. All four are in the free plan (the paid ones are in the tour,
// marked as such). The screenshots are taken from the seeded demo account by
// scripts/capture-marketing-shots.mjs, so every row says its data is sample.

const ROWS: { title: string; body: string; shot: string; alt: string; width: number; height: number }[] = [
  {
    title: "Know if you’re really up or down",
    body: "One look shows what you’ve made or lost, what’s still open and how this month is going. No spreadsheet.",
    shot: "/screenshots/dashboard.png",
    alt: "The dashboard: net P/L, account cash and trade counts across the top, above the performance chart.",
    width: 2400,
    height: 1500,
  },
  {
    title: "Remember why you took every trade",
    body: "Find any trade in seconds, with its screenshots and notes, so you learn from it instead of forgetting it.",
    shot: "/screenshots/trades.png",
    alt: "The trades page: a table of trades with status, result, tags, date, risk/reward and P/L.",
    width: 2400,
    height: 1500,
  },
  {
    title: "See when you break your own rules",
    body: "Write down how you want to trade once. Every trade after that shows whether you stuck to it.",
    shot: "/screenshots/strategies.png",
    alt: "One strategy open: its trades with their P/L on the left, and its five rules on the right, each with a switch to turn it off.",
    width: 2400,
    height: 1500,
  },
  {
    title: "Learn which moods cost you",
    body: "Note how you felt going in, and see how often you win when you’re calm and when it’s FOMO.",
    shot: "/screenshots/emotions.png",
    alt: "The emotions page: trades, win rate, average R and total P/L for each emotion logged before entering.",
    width: 2400,
    height: 1500,
  },
];

export function FeatureRows() {
  return (
    <section>
      <SectionHeadline>What you get from day one, free</SectionHeadline>
      <div className="mx-auto flex w-full max-w-[77rem] flex-col gap-12 px-6 sm:px-10 lg:gap-14">
        {ROWS.map((row) => (
          <div key={row.title} className="grid items-start gap-6 border-t border-zinc-200 pt-6 first:border-0 first:pt-0 dark:border-subtle lg:grid-cols-12 lg:gap-12">
            <div className="lg:col-span-4">
              <h3 className="text-xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50 sm:text-2xl">
                {row.title}
              </h3>
              <p className="mt-3 leading-relaxed text-zinc-600 dark:text-zinc-400">{row.body}</p>
            </div>
            <div className="min-w-0 lg:col-span-8">
              <ProductShotFrame
                src={row.shot}
                alt={row.alt}
                width={row.width}
                height={row.height}
                sizes="(max-width: 1024px) 100vw, 720px"
                caption="Sample data from the demo account"
              />
            </div>
          </div>
        ))}
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          All of this is in the free plan today. It isn’t a trial.
        </p>
      </div>
    </section>
  );
}
