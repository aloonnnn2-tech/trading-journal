// The one confirmed import path ("Facts Alon supplies", docs/design-audit.md).
export function ImportStrip() {
  return (
    <section aria-label="Confirmed imports" className="px-6 pb-12 sm:px-10">
      <p className="mx-auto max-w-6xl text-sm text-zinc-600 dark:text-zinc-400">
        <span className="font-medium text-zinc-900 dark:text-zinc-100">
          Confirmed working: Interactive Brokers screenshots (stocks).
        </span>{" "}
        Manual entry works for any broker or market.
      </p>
    </section>
  );
}
