"use client";

import { useId, useRef } from "react";
import { motion } from "framer-motion";
import { BrandMark } from "@/components/brand-mark";
import { useDialog } from "@/lib/a11y/use-dialog";

// The first thing a new account sees (Alon, 2026-11-19): a welcome, and on the
// same card a look at what the journal gives back -- the sample report (Dec
// 2026; it offered a sixty-trade demo journal before, whose trades the report
// leaves out). Then "How did you hear about us?", then the first import
// (src/components/tour/tour-overlay.tsx runs the order).
export function WelcomeModal({
  offerSample,
  onSample,
  onDone,
}: {
  /** Not for an account that already has trades. */
  offerSample: boolean;
  onSample: () => void;
  onDone: () => void;
}) {
  const titleId = useId();
  const firstRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useDialog({ open: true, onClose: onDone, initialFocusRef: firstRef });

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.25 }}
      className="dialog-backdrop fixed inset-0 z-[200] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="dialog-panel flex max-h-[92vh] w-full max-w-md flex-col items-center gap-4 overflow-y-auto rounded-xl border border-zinc-200 bg-white p-8 text-center shadow-2xl dark:border-subtle dark:bg-card"
      >
        <BrandMark className="h-10 w-10" />
        <div>
          <h1 id={titleId} className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
            Welcome to Trading Lenz
          </h1>
          <p className="mt-2 text-sm text-zinc-500">
            Log your trades in seconds, see which setups actually pay, and catch the mistakes that cost you money.
          </p>
        </div>

        {offerSample ? (
          <div className="flex w-full flex-col gap-2">
            <button
              ref={firstRef}
              onClick={onSample}
              className="w-full rounded-lg bg-primary px-5 py-2.5 text-sm font-medium text-white hover:brightness-110 dark:text-zinc-950"
            >
              See a sample report
            </button>
            <button
              onClick={onDone}
              className="w-full rounded-lg border border-zinc-200 px-5 py-2.5 text-sm text-zinc-700 hover:border-zinc-400 dark:border-subtle dark:text-zinc-200"
            >
              Log my own trades
            </button>
            <p className="text-xs text-zinc-500">
              The sample is 15 made-up trades on their own page. Nothing is added to your journal.
            </p>
          </div>
        ) : (
          <button
            ref={firstRef}
            onClick={onDone}
            className="w-full rounded-lg bg-primary px-5 py-2.5 text-sm font-medium text-white hover:brightness-110 dark:text-zinc-950"
          >
            Get started
          </button>
        )}

        <p className="text-xs text-zinc-400 dark:text-zinc-500">Want the guided tour? It&apos;s always under &ldquo;Guided tours&rdquo; in the menu.</p>
      </div>
    </motion.div>
  );
}
