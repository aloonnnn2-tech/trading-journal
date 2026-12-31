// The one confirmed import path ("Facts Alon supplies", docs/design-audit.md).
export function ImportStrip() {
  return (
    <section aria-label="Confirmed imports" className="px-6 pb-12 sm:px-10">
      <p className="mx-auto max-w-6xl text-sm text-zinc-600 dark:text-zinc-400">
        <span className="font-medium text-zinc-900 dark:text-zinc-100">
          No retyping: snap your Interactive Brokers stock trades and they fill themselves in.
        </span>{" "}
        Trade somewhere else? Add trades by hand from any broker or market.
      </p>
    </section>
  );
}
