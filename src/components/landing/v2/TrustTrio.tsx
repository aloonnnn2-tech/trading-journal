// The trust trio (Phase 3C of docs/design-audit.md), in the wording Alon
// approved on 2026-09-27. Two titles were corrected against the code:
//
//  - "Export every trade", not "everything": api/trades/export sends trades
//    only, and XLSX is the one confirmed format (no CSV claim).
//  - "Edit history on every trade", not "every edit versioned": each trade
//    keeps its newest 50 versions (0023_trade_history_retention.sql).
//
// "Your AI key, never ours" is true of the code -- keys are AES-256-GCM
// encrypted at rest and decrypted per request (src/lib/ai-keys/crypto.ts) --
// but every AI route is paid-only and the paid plan isn't on sale, so it
// says so.

const POINTS: { title: string; body: string; note?: string }[] = [
  {
    title: "Your AI key, never ours",
    body: "The AI features run on a key from your own provider, billed to your account there. We store it encrypted and only decrypt it to make your request.",
    note: "Part of the paid plan, coming soon.",
  },
  {
    title: "Export every trade",
    body: "Download your trades to Excel (XLSX) any time, on the free plan. Your record isn’t locked in.",
  },
  {
    title: "Edit history on every trade",
    body: "Change a trade and the earlier version is kept. Replay the changes in order and restore any of the last 50.",
  },
];

export function TrustTrio() {
  return (
    <section aria-label="Your data" className="mx-auto w-full max-w-[77rem] px-6 sm:px-10">
      <div className="grid gap-8 md:grid-cols-3 md:gap-10">
        {POINTS.map((point) => (
          <div key={point.title}>
            <h3 className="font-semibold text-zinc-900 dark:text-zinc-50">{point.title}</h3>
            <p className="mt-2 text-[15px] leading-relaxed text-zinc-600 dark:text-zinc-400">{point.body}</p>
            {point.note && <p className="mt-2 text-sm text-zinc-500 dark:text-zinc-400">{point.note}</p>}
          </div>
        ))}
      </div>
    </section>
  );
}
