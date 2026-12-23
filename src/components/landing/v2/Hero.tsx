import Link from "next/link";
import { HeroPanel } from "@/components/landing/v2/HeroPanel";

// For beginner swing traders, 0-50 trades in, who don't know their numbers
// yet (Alon chose option B, 2026-11-21).
export function Hero() {
  return (
    <section className="px-6 pt-16 pb-12 sm:px-10 lg:pt-24 lg:pb-16">
      <div className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-14 lg:grid-cols-[1.05fr_1fr] lg:gap-16">
        <div className="flex flex-col items-start gap-6 text-left">
          <h1 className="max-w-2xl text-5xl font-bold leading-[1.02] tracking-heading text-zinc-900 dark:text-zinc-50 sm:text-6xl lg:text-7xl">
            Find out if your trades are actually working.
          </h1>
          <p className="max-w-lg text-lg leading-relaxed text-zinc-600 dark:text-zinc-400">
            Snap a screenshot from your broker and Trading Lenz logs the trade for you.
            As your trades add up, you&apos;ll see your real win rate, your best setups and
            the mistakes that cost you most.
          </p>
          <div className="flex flex-wrap gap-3">
            <Link
              href="/sign-up"
              className="rounded-lg bg-primary px-6 py-3 font-medium text-white hover:bg-primary-hover dark:text-zinc-950"
            >
              Log your first trade free
            </Link>
            <Link
              href="#how-it-works"
              className="rounded-lg border border-zinc-300 px-6 py-3 font-medium text-zinc-900 hover:border-zinc-500 dark:border-zinc-700 dark:text-zinc-100 dark:hover:border-zinc-500"
            >
              See how it works
            </Link>
          </div>
          {/* The proof line. "Every edit versioned" would be false -- each
              trade keeps its newest 50 versions. "Free forever" is a promise
              /paid-plan already makes ("nothing in it expires"). */}
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            Free forever. No card. Export anytime. Edit history on every trade.
          </p>
        </div>
        <figure className="m-0">
          <HeroPanel />
          {/* "Sample", not "from the demo account": the panel's figures are
              hand-drawn illustration, older than the demo account. */}
          <figcaption className="mt-3 text-sm text-zinc-500 dark:text-zinc-400">Sample data</figcaption>
        </figure>
      </div>
    </section>
  );
}
