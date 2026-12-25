"use client";

import { useRouter } from "next/navigation";
import { useId, useState, type FormEvent } from "react";
import { Check, X } from "lucide-react";
import { ScreenshotTradeDialog } from "@/app/trades/screenshot-trade-button";
import { DISMISS_COOKIE } from "@/lib/daily-review/session";
import { MAIN_BUTTON, choiceClass } from "@/components/ui/choice";

const MAX_NOTE = 300;

/**
 * The after-close check-in. "No trade" is a full answer, given the same
 * weight and the same ending as "Yes": what is asked for is the look back,
 * never a trade.
 */
export function DailyReview({
  date,
  question,
  closed,
  done,
  hasTrades,
  accountBalance,
}: {
  date: string;
  question: string;
  closed: string;
  done: boolean;
  hasTrades: boolean;
  accountBalance: number | null;
}) {
  const router = useRouter();
  const noteId = useId();
  const [step, setStep] = useState<"ask" | "note" | "done" | "hidden">("ask");
  const [importing, setImporting] = useState(false);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function complete(traded: boolean) {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/daily-reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ date, traded, note: traded ? null : note }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        setError(body?.error ?? "Couldn't save that. Try again.");
        return;
      }
      setStep("done");
      router.refresh();
    } catch {
      setError("Couldn't save that. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  }

  if (step === "hidden" || (done && step !== "done")) return null;
  if (step === "done") {
    return (
      <p role="status" className="flex items-center gap-2 text-sm text-zinc-700 dark:text-zinc-300">
        <Check aria-hidden className="h-4 w-4 shrink-0 text-primary" strokeWidth={2} />
        Review done.
      </p>
    );
  }

  return (
    <section aria-label="After-close review" className="flex max-w-xl flex-col gap-3">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">{question}</h2>
          <p className="mt-0.5 text-sm text-zinc-500 dark:text-zinc-400">{closed}</p>
        </div>
        <button
          type="button"
          aria-label="Hide this review"
          onClick={() => {
            // Until this day's review has closed; the next day asks afresh.
            document.cookie = `${DISMISS_COOKIE}=${date}; path=/; max-age=${5 * 86_400}; samesite=lax`;
            setStep("hidden");
          }}
          className="rounded-md p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
        >
          <X className="h-4 w-4" strokeWidth={2} />
        </button>
      </div>

      {step === "ask" ? (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={() => (hasTrades ? void complete(true) : setImporting(true))}
            className={choiceClass(false)}
          >
            {hasTrades ? "Yes, it's logged" : "Yes, add a screenshot"}
          </button>
          <button type="button" disabled={saving} onClick={() => setStep("note")} className={choiceClass(false)}>
            {question === "Traded today?" ? "No trade today" : "No trade"}
          </button>
        </div>
      ) : (
        <form
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            void complete(false);
          }}
          className="flex flex-col gap-2"
        >
          <label htmlFor={noteId} className="text-sm text-zinc-600 dark:text-zinc-400">
            What did you watch? One line is enough.
          </label>
          <div className="flex flex-wrap gap-2">
            <input
              id={noteId}
              autoFocus
              value={note}
              maxLength={MAX_NOTE}
              onChange={(e) => setNote(e.target.value)}
              className="min-w-0 flex-1 basis-60 rounded-lg border border-zinc-300 bg-transparent px-3 py-2 text-base outline-none focus:border-primary sm:text-sm dark:border-zinc-700"
            />
            <button type="submit" disabled={saving} className={`rounded-lg px-4 py-2 text-sm disabled:opacity-60 ${MAIN_BUTTON}`}>
              {saving ? "Saving…" : "Done"}
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => setStep("ask")}
              className="px-2 text-sm text-zinc-600 hover:underline dark:text-zinc-400"
            >
              Back
            </button>
          </div>
        </form>
      )}
      {error && (
        <p role="alert" className="text-sm text-loss">
          {error}
        </p>
      )}
      <ScreenshotTradeDialog
        open={importing}
        onClose={() => setImporting(false)}
        accountBalance={accountBalance}
        onSaved={() => void complete(true)}
      />
    </section>
  );
}
