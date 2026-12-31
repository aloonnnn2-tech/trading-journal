import { MAIN_BUTTON } from "@/components/ui/choice";
import Link from "next/link";
import { HeroPanel } from "@/components/landing/v2/HeroPanel";

// For beginner swing traders, 0-50 trades in, who don't know their numbers
// yet (Alon chose option B, 2026-11-21). The page sells the result, not the
// features (Alon, 2026-12-31): what you find out first, how it works after.
export function Hero() {
  return (
    <section className="px-6 pt-16 pb-12 sm:px-10 lg:pt-20 lg:pb-14">
      <div className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-14 lg:grid-cols-[1.05fr_1fr] lg:gap-16">
        <div className="flex flex-col items-start gap-6 text-left">
          <h1 className="max-w-2xl text-5xl font-bold leading-[1.02] tracking-heading text-zinc-900 dark:text-zinc-50 sm:text-6xl">
            Swing traders: find out{" "}
            <span className="text-primary">what&apos;s actually working.</span>
          </h1>
          <p className="max-w-lg text-xl font-medium leading-snug text-second sm:text-2xl">
            Trading Lenz finds your winning patterns in under 20 trades, no math.
          </p>
          <p className="max-w-lg text-lg leading-relaxed text-zinc-600 dark:text-zinc-400">
            See the setup that works best for you, the mistake that costs you most, and how often
            you stick to your own rules. Start with a screenshot of your last trade.
          </p>
          <div className="flex flex-wrap gap-3">
            <Link
              href="/sign-up"
              className={`rounded-lg px-6 py-3 ${MAIN_BUTTON}`}
            >
              Find my winning patterns
            </Link>
            <Link
              href="#how-it-works"
              className="rounded-lg border border-zinc-300 px-6 py-3 font-medium text-zinc-900 hover:border-zinc-500 dark:border-zinc-700 dark:text-zinc-100 dark:hover:border-zinc-500"
            >
              See how it works
            </Link>
          </div>
          {/* The proof line. "Free forever" is a promise /paid-plan already
              makes ("nothing in it expires"). */}
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            Free forever. No card. Your trades are yours to export anytime.
          </p>
        </div>
        <figure className="m-0">
          <HeroPanel />
          {/* The app calls findings on this few trades an early read. */}
          <figcaption className="mt-3 text-sm text-zinc-500 dark:text-zinc-400">
            Sample report from made-up trades. With this few, the app marks each finding as an early read.
          </figcaption>
        </figure>
      </div>
    </section>
  );
}
