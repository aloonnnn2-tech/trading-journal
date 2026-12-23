import Link from "next/link";

export function ClosingCTA() {
  return (
    <section className="px-6 py-20 sm:px-10 sm:py-24">
      <div className="mx-auto flex max-w-6xl flex-col items-start gap-6 md:flex-row md:items-end md:justify-between">
        <div>
          <h2 className="text-3xl font-bold tracking-heading text-zinc-900 dark:text-zinc-50 sm:text-4xl lg:text-h2">
            Start with your next trade.
          </h2>
          <p className="mt-3 max-w-md text-zinc-600 dark:text-zinc-400">
            Trading Lenz finds your winning patterns in under 20 logged trades, no math.
          </p>
        </div>
        <Link
          href="/sign-up"
          className="shrink-0 rounded-lg bg-primary px-6 py-3 font-medium text-white hover:bg-primary-hover dark:text-zinc-950"
        >
          Start journaling free
        </Link>
      </div>
    </section>
  );
}
